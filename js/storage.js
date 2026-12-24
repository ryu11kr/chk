/**
 * 체크첩 — 상태 및 로컬 저장소 관리 모듈
 * - 최초 접속 시 기본 카테고리(장보기·여행·입원)만 제공하고, 챙길 목록과 달력 기록은 비워둠(전역 지침 3)
 */

export const STORAGE_KEY = 'checkmate_mobile_state_v1';
export const CLOUD_SYNC_PREFIX = 'checkmate_google_cloud_v1:';

export function createDefaultCategories() {
  return [
    {
      id: 'grocery',
      name: '장보기',
      items: [
        { id: 'g1', text: '우유' },
        { id: 'g2', text: '계란' },
        { id: 'g3', text: '샐러드' },
        { id: 'g4', text: '닭가슴살' },
        { id: 'g5', text: '생수' },
        { id: 'g6', text: '두부' },
        { id: 'g7', text: '바나나' },
        { id: 'g8', text: '키친타올' },
        { id: 'g9', text: '주방세제' },
        { id: 'g10', text: '에코백' }
      ]
    },
    {
      id: 'travel',
      name: '여행',
      items: [
        { id: 't1', text: '여권·신분증' },
        { id: 't2', text: '항공권' },
        { id: 't3', text: '충전기' },
        { id: 't4', text: '보조배터리' },
        { id: 't5', text: '세면도구' },
        { id: 't6', text: '상비약' },
        { id: 't7', text: '속옷·양말' },
        { id: 't8', text: '멀티어댑터' },
        { id: 't9', text: '접이식우산' },
        { id: 't10', text: '선글라스' }
      ]
    },
    {
      id: 'hospital',
      name: '입원',
      items: [
        { id: 'h1', text: '신분증' },
        { id: 'h2', text: '보험서류' },
        { id: 'h3', text: '실내화' },
        { id: 'h4', text: '물티슈' },
        { id: 'h5', text: '텀블러' },
        { id: 'h6', text: '긴 충전선' },
        { id: 'h7', text: '수건 3장' },
        { id: 'h8', text: '가디건' },
        { id: 'h9', text: '세면도구' },
        { id: 'h10', text: '처방약' }
      ]
    }
  ];
}

export const state = {
  categories: createDefaultCategories(),
  activeCategoryId: 'grocery',
  settingsCategoryId: 'grocery',
  rightItems: [],
  historyByDate: {},
  googleAuth: {
    signedIn: false,
    email: '',
    autoSync: true,
    lastSync: '방금 동기화됨'
  }
};

export function getCloudKey(email) {
  return CLOUD_SYNC_PREFIX + String(email || '').trim().toLowerCase();
}

export function formatSyncTime(label) {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} ${label || '동기화됨'}`;
}

export function pushToGoogleCloud(label) {
  if (!state.googleAuth.signedIn || !state.googleAuth.email) return false;
  try {
    state.googleAuth.lastSync = formatSyncTime(label || '동기화됨');
    localStorage.setItem(
      getCloudKey(state.googleAuth.email),
      JSON.stringify({
        categories: state.categories,
        activeCategoryId: state.activeCategoryId,
        rightItems: state.rightItems,
        historyByDate: state.historyByDate,
        updatedAt: new Date().toISOString()
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function syncWithGoogleCloud(mergeFromCloud) {
  if (!state.googleAuth.signedIn || !state.googleAuth.email) return false;
  try {
    const raw = localStorage.getItem(getCloudKey(state.googleAuth.email));
    const cloud = raw ? JSON.parse(raw) : null;
    if (mergeFromCloud && cloud && typeof cloud === 'object') {
      if (Array.isArray(cloud.categories)) {
        cloud.categories.forEach((cCat) => {
          const localCat = state.categories.find(
            (l) => l.id === cCat.id || l.name === cCat.name
          );
          if (!localCat) {
            state.categories.push(JSON.parse(JSON.stringify(cCat)));
          } else if (Array.isArray(cCat.items)) {
            cCat.items.forEach((cItem) => {
              if (!localCat.items.some((li) => li.id === cItem.id || li.text === cItem.text)) {
                localCat.items.push(JSON.parse(JSON.stringify(cItem)));
              }
            });
          }
        });
      }
      if (Array.isArray(cloud.rightItems)) {
        cloud.rightItems.forEach((cRight) => {
          if (!state.rightItems.some((r) => r.id === cRight.id)) {
            state.rightItems.push(JSON.parse(JSON.stringify(cRight)));
          }
        });
      }
      if (cloud.historyByDate && typeof cloud.historyByDate === 'object') {
        Object.keys(cloud.historyByDate).forEach((dateKey) => {
          const cList = Array.isArray(cloud.historyByDate[dateKey]) ? cloud.historyByDate[dateKey] : [];
          if (!Array.isArray(state.historyByDate[dateKey])) {
            state.historyByDate[dateKey] = JSON.parse(JSON.stringify(cList));
          } else {
            cList.forEach((cEntry) => {
              if (!state.historyByDate[dateKey].some((le) => le.id === cEntry.id)) {
                state.historyByDate[dateKey].push(JSON.parse(JSON.stringify(cEntry)));
              }
            });
          }
        });
      }
    }
    pushToGoogleCloud('동기화 완료');
    persistLocalState();
    return true;
  } catch {
    return false;
  }
}

function persistLocalState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        categories: state.categories,
        activeCategoryId: state.activeCategoryId,
        rightItems: state.rightItems,
        googleAuth: state.googleAuth,
        historyByDate: state.historyByDate
      })
    );
  } catch {
    /* ignore storage quota / privacy mode */
  }
}

export function saveState() {
  if (state.googleAuth.signedIn && state.googleAuth.autoSync) {
    pushToGoogleCloud('자동 동기화됨');
  }
  persistLocalState();
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved && Array.isArray(saved.categories) && saved.categories.length > 0) {
      state.categories = saved.categories;
      if (saved.activeCategoryId && state.categories.some((c) => c.id === saved.activeCategoryId)) {
        state.activeCategoryId = saved.activeCategoryId;
      } else {
        state.activeCategoryId = state.categories[0].id;
      }
      state.settingsCategoryId = state.activeCategoryId;
      if (Array.isArray(saved.rightItems)) {
        state.rightItems = saved.rightItems;
      }
      if (saved.googleAuth && typeof saved.googleAuth === 'object') {
        state.googleAuth = Object.assign(state.googleAuth, saved.googleAuth);
      }
      if (saved.historyByDate && typeof saved.historyByDate === 'object') {
        state.historyByDate = saved.historyByDate;
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
}

export function resetAllDeviceData() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    if (state.googleAuth.email) {
      localStorage.removeItem(getCloudKey(state.googleAuth.email));
    }
  } catch {
    /* ignore */
  }
  state.categories = createDefaultCategories();
  state.activeCategoryId = state.categories[0].id;
  state.settingsCategoryId = state.categories[0].id;
  state.rightItems = [];
  state.historyByDate = {};
  state.googleAuth = {
    signedIn: false,
    email: '',
    autoSync: true,
    lastSync: '방금 동기화됨'
  };
}
