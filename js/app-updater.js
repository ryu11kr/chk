/**
 * 체크첩 — PWA 업데이트 배너 및 빌드 추적 (전역 지침 표준)
 * - version.json의 build 번호 비교(nextBuild > loadedBuild) 단일 기준
 * - fetchBuildVersion() 실패 시 loadedBuild를 1 등으로 폴백하지 않고 null 유지
 * - 새로고침 전 loadedBuild 덮어쓰기 금지
 * - latestKnownBuild / dismissedBuild / UPDATE_TARGET_BUILD_KEY 분리
 * - controllerchange 리로드는 사용자 명시적 업데이트 요청 시에만 실행
 * - 프로덕션 폴링 5분(300s), 로컬 개발 서버 3초, 이벤트 연타 60초 게이트
 */

const VERSION_URL = './version.json';
const DISMISSED_BUILD_KEY = 'chk_dismissed_build';
const UPDATE_TARGET_BUILD_KEY = 'chk_update_target_build';
const LOCAL_POLL_INTERVAL_MS = 3 * 1000;
const PROD_POLL_INTERVAL_MS = 5 * 60 * 1000;
const MIN_CHECK_GAP_MS = 60 * 1000;

let loadedBuild = null;
let latestKnownBuild = null;
let dismissedBuild = readStoredBuild(DISMISSED_BUILD_KEY);
let swRegistration = null;
let waitingWorker = null;
let reloadRequestedByUser = false;
let isReloading = false;
let checkInFlight = false;
let lastCheckAt = 0;
let pollTimer = null;

function isLocalDevHost() {
  const { hostname, protocol } = window.location;
  return protocol.startsWith('http') && (hostname === 'localhost' || hostname === '127.0.0.1');
}

function readStoredBuild(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeStoredBuild(key, value) {
  try {
    if (value === null || value === undefined) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, String(value));
    }
  } catch {
    /* ignore */
  }
}

export async function fetchBuildVersion() {
  try {
    const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const num = Number(data && data.build);
    return Number.isInteger(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

function renderBuildLabel(build) {
  const el = document.getElementById('app-build-label');
  if (el && Number.isInteger(build) && build > 0) {
    el.textContent = `빌드 ${build}`;
  }
}

function showUpdateBanner(nextBuild) {
  const banner = document.getElementById('update-banner');
  const textEl = document.getElementById('update-banner-text');
  if (!banner) return;
  if (textEl) {
    textEl.textContent = Number.isInteger(nextBuild)
      ? `새 버전(빌드 ${nextBuild})이 준비되었습니다.`
      : '새 버전이 준비되었습니다.';
  }
  banner.hidden = false;
}

function hideUpdateBanner() {
  const banner = document.getElementById('update-banner');
  if (banner) banner.hidden = true;
}

function checkCompletedDialog() {
  const targetBuild = readStoredBuild(UPDATE_TARGET_BUILD_KEY);
  if (!targetBuild) return;
  if (loadedBuild !== null && loadedBuild >= targetBuild) {
    writeStoredBuild(UPDATE_TARGET_BUILD_KEY, null);
    const modal = document.getElementById('update-complete-modal');
    const msg = document.getElementById('update-complete-message');
    if (msg) msg.textContent = `빌드 ${loadedBuild}로 업데이트되었습니다.`;
    if (modal) modal.hidden = false;
  }
}

function performReload() {
  if (isReloading) return;
  isReloading = true;
  if (latestKnownBuild) {
    writeStoredBuild(UPDATE_TARGET_BUILD_KEY, latestKnownBuild);
  }
  if (waitingWorker) {
    try {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      window.location.reload();
    }
  } else {
    window.location.reload();
  }
}

export async function checkForUpdates(manual = false) {
  if (checkInFlight) return { updated: false, reason: 'busy' };
  const now = Date.now();
  if (!manual && !isLocalDevHost() && now - lastCheckAt < MIN_CHECK_GAP_MS) {
    return { updated: false, reason: 'throttled' };
  }

  checkInFlight = true;
  lastCheckAt = now;
  try {
    if (swRegistration) {
      try {
        await swRegistration.update();
      } catch {
        /* ignore offline sw update */
      }
    }
    const nextBuild = await fetchBuildVersion();
    if (nextBuild === null) {
      return { updated: false, reason: 'fetch_failed' };
    }

    if (loadedBuild === null) {
      loadedBuild = nextBuild;
      latestKnownBuild = nextBuild;
      renderBuildLabel(loadedBuild);
      checkCompletedDialog();
      return { updated: false, reason: 'initialized', build: loadedBuild };
    }

    latestKnownBuild = Math.max(latestKnownBuild || loadedBuild, nextBuild);
    const buildIncreased = nextBuild > loadedBuild;

    if (buildIncreased) {
      if (manual || dismissedBuild !== nextBuild) {
        showUpdateBanner(nextBuild);
      }
      return { updated: true, nextBuild };
    }

    return { updated: false, reason: 'latest', build: loadedBuild };
  } finally {
    checkInFlight = false;
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  const interval = isLocalDevHost() ? LOCAL_POLL_INTERVAL_MS : PROD_POLL_INTERVAL_MS;
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      checkForUpdates(false);
    }
  }, interval);
}

export async function initAppUpdater() {
  loadedBuild = await fetchBuildVersion();
  if (loadedBuild !== null) {
    latestKnownBuild = loadedBuild;
    renderBuildLabel(loadedBuild);
    checkCompletedDialog();
  }

  const laterBtn = document.getElementById('update-later-btn');
  const nowBtn = document.getElementById('update-now-btn');
  const completeOkBtn = document.getElementById('update-complete-ok-btn');
  const completeModal = document.getElementById('update-complete-modal');

  if (laterBtn) {
    laterBtn.addEventListener('click', () => {
      if (latestKnownBuild) {
        dismissedBuild = latestKnownBuild;
        writeStoredBuild(DISMISSED_BUILD_KEY, dismissedBuild);
      }
      hideUpdateBanner();
    });
  }

  if (nowBtn) {
    nowBtn.addEventListener('click', () => {
      reloadRequestedByUser = true;
      performReload();
    });
  }

  if (completeOkBtn && completeModal) {
    completeOkBtn.addEventListener('click', () => {
      completeModal.hidden = true;
    });
  }

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    try {
      const swUrl = loadedBuild ? `./sw.js?build=${loadedBuild}` : './sw.js';
      swRegistration = await navigator.serviceWorker.register(swUrl);
      if (swRegistration.waiting) {
        waitingWorker = swRegistration.waiting;
      }
      swRegistration.addEventListener('updatefound', () => {
        const installing = swRegistration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = installing;
            checkForUpdates(false);
          }
        });
      });

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadRequestedByUser && !isReloading) {
          isReloading = true;
          window.location.reload();
        }
      });
    } catch {
      /* ignore sw registration errors */
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForUpdates(false);
    }
  });
  window.addEventListener('online', () => checkForUpdates(false));
  window.addEventListener('focus', () => checkForUpdates(false));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) checkForUpdates(false);
  });

  startPolling();
}
