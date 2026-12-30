/**
 * 체크첩 — Google OAuth & Supabase 클라우드 동기화 모듈
 * - 찰칵첩 표준 흐름: /api/google-auth -> /api/google-auth-callback -> Supabase grant_type=id_token
 * - 100명 규모 동시 사용 요청 절감 원칙(전역 지침 11):
 *   - Pull 쿨다운 5분, 포커스/복귀 이벤트 60초 게이트
 *   - 변경 없을 때 불필요한 upsert 금지 (dirty 플래그 + 1.5초 디바운스)
 *   - Tombstone(삭제 기록) 기반 병합으로 삭제 항목 부활 방지
 */

import { CHK_AUTH_SESSION_KEY } from './chk-google-oauth-finish.js';

const TOMBSTONE_TTL_MS = 120 * 24 * 60 * 60 * 1000;
const PULL_COOLDOWN_MS = 5 * 60 * 1000;
const VISIBILITY_GATE_MS = 60 * 1000;
const PUSH_DEBOUNCE_MS = 1500;
const LS_LAST_PULL_AT = 'chk_last_cloud_pull_at_v1';
const LS_CLOUD_DIRTY = 'chk_cloud_dirty_v1';

let currentSession = null;
let runtimeConfig = {
  configured: false,
  supabaseUrl: '',
  supabaseAnonKey: '',
  checked: false
};
let pushTimer = null;
let syncInFlight = false;
let lastVisibilityCheckAt = 0;

export function pruneTombstones(map) {
  const out = {};
  const now = Date.now();
  for (const [key, at] of Object.entries(map || {})) {
    const t = new Date(String(at)).getTime();
    if (key && Number.isFinite(t) && now - t < TOMBSTONE_TTL_MS) {
      out[key] = new Date(t).toISOString();
    }
  }
  return out;
}

export function unionTombstones(a, b) {
  const out = { ...(a || {}) };
  for (const [key, at] of Object.entries(b || {})) {
    const nextMs = new Date(String(at)).getTime();
    const prevMs = out[key] ? new Date(String(out[key])).getTime() : 0;
    if (Number.isFinite(nextMs) && nextMs > prevMs) {
      out[key] = new Date(nextMs).toISOString();
    }
  }
  return pruneTombstones(out);
}

function toMs(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val) {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function isKilledByTombstone(tombstones, key, itemUpdatedAt) {
  const delIso = tombstones && tombstones[key];
  if (!delIso) return false;
  const delMs = toMs(delIso, 0);
  const itemMs = toMs(itemUpdatedAt, 0);
  return delMs >= itemMs;
}

function mergeOrderedList(primaryList, secondaryList, resolveItem, getId) {
  const map = new Map();
  primaryList.forEach((item) => {
    const id = getId(item);
    if (id) map.set(id, item);
  });
  secondaryList.forEach((item) => {
    const id = getId(item);
    if (!id) return;
    if (map.has(id)) {
      map.set(id, resolveItem(map.get(id), item));
    } else {
      map.set(id, item);
    }
  });

  const result = [];
  const seen = new Set();
  primaryList.forEach((item) => {
    const id = getId(item);
    if (id && !seen.has(id) && map.has(id)) {
      seen.add(id);
      result.push(map.get(id));
    }
  });
  secondaryList.forEach((item) => {
    const id = getId(item);
    if (id && !seen.has(id) && map.has(id)) {
      seen.add(id);
      result.push(map.get(id));
    }
  });
  return result;
}

/**
 * 로컬 상태와 클라우드 상태를 Tombstone·타임스탬프 기준으로 무손실 병합
 */
export function mergeChecklistStates(local, cloud) {
  const tombstones = unionTombstones(local?.tombstones, cloud?.tombstones);

  const localCats = Array.isArray(local?.categories) ? local.categories : [];
  const cloudCats = Array.isArray(cloud?.categories) ? cloud.categories : [];
  const cloudCatOrderNewer =
    toMs(cloud?.categoriesOrderUpdatedAt, 0) > toMs(local?.categoriesOrderUpdatedAt, 0);

  const primaryCats = cloudCatOrderNewer ? cloudCats : localCats;
  const secondaryCats = cloudCatOrderNewer ? localCats : cloudCats;

  const mergeItemsForCat = (catId, catA, catB) => {
    const itemsA = Array.isArray(catA?.items) ? catA.items : [];
    const itemsB = Array.isArray(catB?.items) ? catB.items : [];
    const bNewerOrder = toMs(catB?.itemsOrderUpdatedAt, 0) > toMs(catA?.itemsOrderUpdatedAt, 0);
    const pItems = bNewerOrder ? itemsB : itemsA;
    const sItems = bNewerOrder ? itemsA : itemsB;

    const merged = mergeOrderedList(
      pItems,
      sItems,
      (first, second) => (toMs(second.updatedAt, 0) > toMs(first.updatedAt, 0) ? { ...second } : { ...first }),
      (it) => it && it.id
    ).filter((it) => !isKilledByTombstone(tombstones, `item:${catId}:${it.id}`, it.updatedAt));

    return {
      items: merged.map((it) => ({ ...it })),
      itemsOrderUpdatedAt: Math.max(toMs(catA?.itemsOrderUpdatedAt, 0), toMs(catB?.itemsOrderUpdatedAt, 0))
    };
  };

  let mergedCategories = mergeOrderedList(
    primaryCats,
    secondaryCats,
    (first, second) => {
      const winner = toMs(second.updatedAt, 0) > toMs(first.updatedAt, 0) ? second : first;
      const { items, itemsOrderUpdatedAt } = mergeItemsForCat(first.id, first, second);
      return {
        id: first.id,
        name: winner.name,
        updatedAt: Math.max(toMs(first.updatedAt, 0), toMs(second.updatedAt, 0)),
        itemsOrderUpdatedAt,
        items
      };
    },
    (c) => c && c.id
  )
    .map((c) => {
      if (typeof c.itemsOrderUpdatedAt === 'number') return c;
      const filtered = (Array.isArray(c.items) ? c.items : []).filter(
        (it) => !isKilledByTombstone(tombstones, `item:${c.id}:${it.id}`, it.updatedAt)
      );
      return { ...c, items: filtered.map((it) => ({ ...it })) };
    })
    .filter((c) => !isKilledByTombstone(tombstones, `cat:${c.id}`, c.updatedAt));

  if (mergedCategories.length === 0 && localCats.length > 0) {
    mergedCategories = [JSON.parse(JSON.stringify(localCats[0]))];
  }

  // 오른쪽 챙길 목록 병합
  const rightClearedAt = Math.max(
    toMs(local?.rightItemsClearedAt, 0),
    toMs(cloud?.rightItemsClearedAt, 0)
  );
  const localRight = Array.isArray(local?.rightItems) ? local.rightItems : [];
  const cloudRight = Array.isArray(cloud?.rightItems) ? cloud.rightItems : [];
  const cloudRightOrderNewer =
    toMs(cloud?.rightItemsOrderUpdatedAt, 0) > toMs(local?.rightItemsOrderUpdatedAt, 0);

  const mergedRightItems = mergeOrderedList(
    cloudRightOrderNewer ? cloudRight : localRight,
    cloudRightOrderNewer ? localRight : cloudRight,
    (first, second) => (toMs(second.updatedAt, 0) > toMs(first.updatedAt, 0) ? { ...second } : { ...first }),
    (it) => it && it.id
  )
    .filter((it) => {
      const itemMs = toMs(it.updatedAt, 0);
      if (rightClearedAt > 0 && rightClearedAt >= itemMs) return false;
      return !isKilledByTombstone(tombstones, `right:${it.id}`, itemMs);
    })
    .map((it) => ({ ...it }));

  // 달력 기록 병합
  const localHist = local?.historyByDate && typeof local.historyByDate === 'object' ? local.historyByDate : {};
  const cloudHist = cloud?.historyByDate && typeof cloud.historyByDate === 'object' ? cloud.historyByDate : {};
  const allDateKeys = new Set([...Object.keys(localHist), ...Object.keys(cloudHist)]);
  const mergedHistory = {};

  allDateKeys.forEach((dateKey) => {
    const lList = Array.isArray(localHist[dateKey]) ? localHist[dateKey] : [];
    const cList = Array.isArray(cloudHist[dateKey]) ? cloudHist[dateKey] : [];
    const entryMap = new Map();

    [...lList, ...cList].forEach((entry) => {
      if (!entry || !entry.id) return;
      const entryMs = toMs(entry.updatedAt || entry.createdAt, 0);
      if (isKilledByTombstone(tombstones, `hist:${dateKey}:${entry.id}`, entryMs)) return;
      const prev = entryMap.get(entry.id);
      if (!prev || entryMs > toMs(prev.updatedAt || prev.createdAt, 0)) {
        entryMap.set(entry.id, JSON.parse(JSON.stringify(entry)));
      }
    });

    const list = Array.from(entryMap.values()).sort(
      (a, b) => toMs(b.createdAt, 0) - toMs(a.createdAt, 0)
    );
    if (list.length > 0) {
      mergedHistory[dateKey] = list;
    }
  });

  // 활성 카테고리 결정
  const cloudActiveNewer =
    toMs(cloud?.activeCategoryUpdatedAt, 0) > toMs(local?.activeCategoryUpdatedAt, 0);
  const preferredActiveId = cloudActiveNewer ? cloud?.activeCategoryId : local?.activeCategoryId;
  const activeCategoryId = mergedCategories.some((c) => c.id === preferredActiveId)
    ? preferredActiveId
    : mergedCategories[0]?.id || 'grocery';

  return {
    categories: mergedCategories,
    categoriesOrderUpdatedAt: Math.max(
      toMs(local?.categoriesOrderUpdatedAt, 0),
      toMs(cloud?.categoriesOrderUpdatedAt, 0)
    ),
    activeCategoryId,
    activeCategoryUpdatedAt: Math.max(
      toMs(local?.activeCategoryUpdatedAt, 0),
      toMs(cloud?.activeCategoryUpdatedAt, 0)
    ),
    rightItems: mergedRightItems,
    rightItemsOrderUpdatedAt: Math.max(
      toMs(local?.rightItemsOrderUpdatedAt, 0),
      toMs(cloud?.rightItemsOrderUpdatedAt, 0)
    ),
    rightItemsClearedAt: rightClearedAt,
    historyByDate: mergedHistory,
    tombstones,
    updatedAt: Math.max(toMs(local?.updatedAt, 0), toMs(cloud?.updatedAt, 0), Date.now())
  };
}

export function restoreAuthSession() {
  try {
    const raw = window.localStorage.getItem(CHK_AUTH_SESSION_KEY);
    if (!raw) {
      currentSession = null;
      return null;
    }
    const parsed = JSON.parse(raw);
    if (parsed && parsed.email && parsed.accessToken) {
      currentSession = parsed;
      return currentSession;
    }
  } catch {
    /* ignore */
  }
  currentSession = null;
  return null;
}

export function getAuthSession() {
  return currentSession;
}

export function isSignedIn() {
  return Boolean(currentSession && currentSession.email && currentSession.accessToken);
}

function saveSession(sessionObj) {
  currentSession = sessionObj;
  try {
    if (sessionObj) {
      window.localStorage.setItem(CHK_AUTH_SESSION_KEY, JSON.stringify(sessionObj));
    } else {
      window.localStorage.removeItem(CHK_AUTH_SESSION_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function consumeJustSignedInFlag() {
  if (!currentSession || !currentSession.justSignedIn) return false;
  const next = { ...currentSession };
  delete next.justSignedIn;
  saveSession(next);
  return true;
}

export async function refreshCloudStatus(force = false) {
  if (runtimeConfig.checked && !force) return runtimeConfig;
  try {
    const res = await fetch('./api/sync-status');
    if (!res.ok) return runtimeConfig;
    const data = await res.json();
    runtimeConfig = {
      configured: Boolean(data && data.configured),
      supabaseUrl: data && data.supabaseUrl ? String(data.supabaseUrl).replace(/\/+$/, '') : '',
      supabaseAnonKey: data && data.supabaseAnonKey ? String(data.supabaseAnonKey) : '',
      checked: true
    };
  } catch {
    /* keep existing */
  }
  return runtimeConfig;
}

export async function ensureFreshSession() {
  if (!currentSession || !currentSession.accessToken) return null;
  const cfg = await refreshCloudStatus();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) return currentSession;

  const expiresAt = Number(currentSession.expiresAt || 0);
  const needsRefresh = expiresAt > 0 && expiresAt - Date.now() < 60 * 1000;
  if (!needsRefresh || !currentSession.refreshToken) return currentSession;

  try {
    const res = await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseAnonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ refresh_token: currentSession.refreshToken })
    });
    if (res.ok) {
      const refreshed = await res.json();
      if (refreshed && refreshed.access_token) {
        saveSession({
          ...currentSession,
          accessToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token || currentSession.refreshToken,
          expiresAt: refreshed.expires_at
            ? Number(refreshed.expires_at) * 1000
            : Date.now() + (Number(refreshed.expires_in) || 3600) * 1000
        });
      }
    } else if (res.status === 400 || res.status === 401) {
      signOutGoogle();
      return null;
    }
  } catch {
    /* network error: keep session */
  }
  return currentSession;
}

export async function startGoogleLogin() {
  const cfg = await refreshCloudStatus(true);
  if (!cfg.configured) {
    return {
      ok: false,
      reason: 'not_configured',
      message: 'Google 로그인 환경 변수(GOOGLE_CHK_CLIENT_ID/SECRET, SUPABASE_URL/ANON_KEY) 설정이 아직 완료되지 않았습니다.'
    };
  }
  const returnPath = window.location.pathname || '/';
  window.location.href = `./api/google-auth?return=${encodeURIComponent(returnPath)}`;
  return { ok: true, redirecting: true };
}

export function signOutGoogle() {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  saveSession(null);
  try {
    window.localStorage.removeItem(LS_LAST_PULL_AT);
    window.localStorage.removeItem(LS_CLOUD_DIRTY);
  } catch {
    /* ignore */
  }
}

export function markCloudDirty() {
  try {
    window.localStorage.setItem(LS_CLOUD_DIRTY, '1');
  } catch {
    /* ignore */
  }
}

function clearCloudDirty() {
  try {
    window.localStorage.removeItem(LS_CLOUD_DIRTY);
  } catch {
    /* ignore */
  }
}

function isCloudDirty() {
  try {
    return window.localStorage.getItem(LS_CLOUD_DIRTY) === '1';
  } catch {
    return false;
  }
}

function readLastPullAt() {
  try {
    return Number(window.localStorage.getItem(LS_LAST_PULL_AT) || 0) || 0;
  } catch {
    return 0;
  }
}

function writeLastPullAt(ts = Date.now()) {
  try {
    window.localStorage.setItem(LS_LAST_PULL_AT, String(ts));
  } catch {
    /* ignore */
  }
}

async function callCheckSync(method, body = null) {
  const session = await ensureFreshSession();
  if (!session || !session.accessToken) {
    throw new Error('login_required');
  }
  const res = await fetch('./api/check-sync', {
    method,
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store'
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function pushChecklistStateToCloud(snapshot) {
  if (!isSignedIn()) return { ok: false, reason: 'not_signed_in' };
  const cfg = await refreshCloudStatus();
  if (!cfg.configured) return { ok: false, reason: 'not_configured' };

  try {
    await callCheckSync('POST', { action: 'upsert', state: snapshot });
    clearCloudDirty();
    return { ok: true };
  } catch (err) {
    markCloudDirty();
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

export async function deleteAllChecklistCloudData() {
  if (!isSignedIn()) return { ok: false, reason: 'not_signed_in' };
  try {
    await callCheckSync('POST', { action: 'delete_all' });
    clearCloudDirty();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      status: err && err.status ? err.status : 0,
      error: err && err.message ? err.message : String(err)
    };
  }
}

export function scheduleCloudPush(getSnapshot, onSynced) {
  if (!isSignedIn()) return;
  markCloudDirty();
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    if (!isSignedIn()) return;
    const res = await pushChecklistStateToCloud(getSnapshot());
    if (res.ok && typeof onSynced === 'function') {
      onSynced('자동 동기화됨');
    }
  }, PUSH_DEBOUNCE_MS);
}

/**
 * 클라우드에서 상태를 가져와 로컬 상태와 병합한 뒤, 변경이 있으면 업로드
 */
export async function syncChecklistWithCloud({
  getLocalSnapshot,
  applyMergedState,
  force = false,
  onStatusChange
}) {
  if (!isSignedIn()) return { ok: false, reason: 'not_signed_in' };
  if (syncInFlight) return { ok: false, reason: 'busy' };

  const now = Date.now();
  if (!force && !isCloudDirty() && now - readLastPullAt() < PULL_COOLDOWN_MS) {
    return { ok: true, skipped: true, reason: 'cooldown' };
  }

  const cfg = await refreshCloudStatus();
  if (!cfg.configured) return { ok: false, reason: 'not_configured' };

  syncInFlight = true;
  try {
    const remote = await callCheckSync('GET');
    writeLastPullAt(Date.now());

    const localSnap = getLocalSnapshot();
    const remoteSnap = remote && remote.state ? remote.state : null;

    if (remoteSnap && typeof remoteSnap === 'object') {
      const merged = mergeChecklistStates(localSnap, remoteSnap);
      applyMergedState(merged);
      const pushRes = await pushChecklistStateToCloud(merged);
      if (pushRes.ok && typeof onStatusChange === 'function') {
        onStatusChange('동기화 완료');
      }
      return { ok: pushRes.ok, merged: true };
    } else {
      const pushRes = await pushChecklistStateToCloud(localSnap);
      if (pushRes.ok && typeof onStatusChange === 'function') {
        onStatusChange('동기화 완료');
      }
      return { ok: pushRes.ok, initialized: true };
    }
  } catch (err) {
    if (err && err.status === 401) {
      signOutGoogle();
    }
    return { ok: false, error: err && err.message ? err.message : String(err) };
  } finally {
    syncInFlight = false;
  }
}

export function shouldRunVisibilitySync() {
  const now = Date.now();
  if (now - lastVisibilityCheckAt < VISIBILITY_GATE_MS) return false;
  lastVisibilityCheckAt = now;
  return true;
}
