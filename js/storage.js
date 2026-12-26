/**
 * 체크첩 — 상태 및 로컬 저장소 관리 모듈
 * - 최초 접속 시 기본 카테고리만 제공하고, 챙길 목록과 달력 기록은 비워둠(전역 지침 3)
 * - 삭제 기록(tombstones) 및 타임스탬프 기반 클라우드 동기화 지원(전역 지침 11)
 */

import {
  restoreAuthSession,
  isSignedIn,
  getAuthSession,
  pruneTombstones,
  scheduleCloudPush,
  markCloudDirty
} from './cloud-sync.js';

export const STORAGE_KEY = 'checkmate_mobile_state_v1';
export const CATALOG_VERSION = 2;

export function createDefaultCategories() {
  return [
    {
      id: 'grocery',
      name: '장보기',
      items: [
        { id: 'g1', text: '계란 10구' },
        { id: 'g2', text: '계란 15구' },
        { id: 'g3', text: '계란 30구 (특란)' },
        { id: 'g4', text: '생수 500ml (20병)' },
        { id: 'g5', text: '생수 2L (6병)' },
        { id: 'g6', text: '탄산수 (12캔)' },
        { id: 'g7', text: '우유 900ml' },
        { id: 'g8', text: '저지방 우유 900ml' },
        { id: 'g9', text: '멸균우유 200ml (팩)' },
        { id: 'g10', text: '그릭요거트' },
        { id: 'g11', text: '두부 (부침용)' },
        { id: 'g12', text: '두부 (찌개용)' },
        { id: 'g13', text: '콩나물·숙주' },
        { id: 'g14', text: '양파 (망)' },
        { id: 'g15', text: '대파 (1단)' },
        { id: 'g16', text: '깐마늘·다진마늘' },
        { id: 'g17', text: '감자·고구마' },
        { id: 'g18', text: '샐러드 믹스' },
        { id: 'g19', text: '방울토마토' },
        { id: 'g20', text: '바나나 (1송이)' },
        { id: 'g21', text: '사과 (4~6입)' },
        { id: 'g22', text: '닭가슴살' },
        { id: 'g23', text: '돼지고기 (삼겹·목살)' },
        { id: 'g24', text: '소고기 (국거리·불고기)' },
        { id: 'g25', text: '김치 (포기·맛김치)' },
        { id: 'g26', text: '즉석밥 (묶음)' },
        { id: 'g27', text: '라면 (멀티팩)' },
        { id: 'g28', text: '식빵·베이글' },
        { id: 'g29', text: '올리브유·식용유' },
        { id: 'g30', text: '키친타올 (롤)' },
        { id: 'g31', text: '두루마리 휴지' },
        { id: 'g32', text: '주방세제' },
        { id: 'g33', text: '세탁세제·섬유유연제' },
        { id: 'g34', text: '종량제 봉투' },
        { id: 'g35', text: '장바구니 에코백' }
      ]
    },
    {
      id: 'travel',
      name: '여행',
      items: [
        { id: 't1', text: '신분증·주민등록증' },
        { id: 't2', text: '여권 (유효기간 확인)' },
        { id: 't3', text: '항공권·E-티켓' },
        { id: 't4', text: '숙소 바우처·예약내역' },
        { id: 't5', text: '교통패스·운전면허증' },
        { id: 't6', text: '신용카드·해외결제카드' },
        { id: 't7', text: '현금·현지화폐' },
        { id: 't8', text: '유심·eSIM·로밍' },
        { id: 't9', text: '스마트폰 충전기' },
        { id: 't10', text: '고속충전 케이블' },
        { id: 't11', text: '보조배터리 (기내용)' },
        { id: 't12', text: '멀티어댑터 (110V/220V)' },
        { id: 't13', text: '멀티탭 (여행용)' },
        { id: 't14', text: '이어폰·노이즈캔슬링' },
        { id: 't15', text: '세면도구 (치약·칫솔)' },
        { id: 't16', text: '클렌징·스킨케어 소분' },
        { id: 't17', text: '선크림·립밤' },
        { id: 't18', text: '면도기·머리끈·빗' },
        { id: 't19', text: '속옷·양말 (여분 포함)' },
        { id: 't20', text: '상의·하의 (일정별)' },
        { id: 't21', text: '잠옷·실내복' },
        { id: 't22', text: '얇은 겉옷·바람막이' },
        { id: 't23', text: '상비약 (두통·소화·지사제)' },
        { id: 't24', text: '밴드·연고·멀미약' },
        { id: 't25', text: '접이식 우산·우비' },
        { id: 't26', text: '선글라스·모자' },
        { id: 't27', text: '지퍼백·압축팩·세탁망' },
        { id: 't28', text: '목베개·안대·귀마개' }
      ]
    },
    {
      id: 'hospital',
      name: '입원',
      items: [
        { id: 'h1', text: '신분증' },
        { id: 'h2', text: '입원안내문·진료의뢰서' },
        { id: 'h3', text: '실손보험 청구 서류' },
        { id: 'h4', text: '기존 복용 처방약' },
        { id: 'h5', text: '보호자 출입증·신분증' },
        { id: 'h6', text: '미끄럼 방지 실내화' },
        { id: 'h7', text: '슬리퍼 (화장실용)' },
        { id: 'h8', text: '개인 텀블러·빨대' },
        { id: 'h9', text: '물티슈 (캡형 대용량)' },
        { id: 'h10', text: '각티슈·미니티슈' },
        { id: 'h11', text: '긴 충전 케이블 (2m+)' },
        { id: 'h12', text: '멀티탭 (2~3구)' },
        { id: 'h13', text: '보조배터리' },
        { id: 'h14', text: '수건 3~4장' },
        { id: 'h15', text: '세면도구·바디워시' },
        { id: 'h16', text: '로션·립밤 (건조 대비)' },
        { id: 'h17', text: '가디건·얇은 겉옷' },
        { id: 'h18', text: '편한 여벌 속옷·양말' },
        { id: 'h19', text: '앞여밈 환자복·잠옷' },
        { id: 'h20', text: '이어폰·귀마개·안대' },
        { id: 'h21', text: '간식·생수 500ml' },
        { id: 'h22', text: '비닐봉투·빨래주머니' },
        { id: 'h23', text: '손소독제·마스크' }
      ]
    },
    {
      id: 'camping',
      name: '캠핑·차박',
      items: [
        { id: 'cp1', text: '텐트·타프·폴대' },
        { id: 'cp2', text: '팩·스트링·망치' },
        { id: 'cp3', text: '방수포·그라운드시트' },
        { id: 'cp4', text: '캠핑 의자·테이블' },
        { id: 'cp5', text: '자충매트·발포매트' },
        { id: 'cp6', text: '침낭·이불·베개' },
        { id: 'cp7', text: '랜턴 (메인·서브)' },
        { id: 'cp8', text: '헤드랜턴·스트링라이트' },
        { id: 'cp9', text: '버너·이소가스·부탄가스' },
        { id: 'cp10', text: '코펠·냄비·프라이팬' },
        { id: 'cp11', text: '식기·수저·집게·가위' },
        { id: 'cp12', text: '아이스박스·보냉백' },
        { id: 'cp13', text: '아이스팩·얼음물' },
        { id: 'cp14', text: '생수 2L (취사용)' },
        { id: 'cp15', text: '휴대용 선풍기·서큘레이터' },
        { id: 'cp16', text: '핫팩·전기요 (동계)' },
        { id: 'cp17', text: '모기향·벌레퇴치제' },
        { id: 'cp18', text: '일산화탄소 경보기' },
        { id: 'cp19', text: '키친타올·물티슈·호일' },
        { id: 'cp20', text: '설거지 세제·수세미' },
        { id: 'cp21', text: '쓰레기봉투 (일반·재활용)' },
        { id: 'cp22', text: '구급상자·화상연고' },
        { id: 'cp23', text: '파워뱅크·릴선' }
      ]
    },
    {
      id: 'fitness',
      name: '운동·수영',
      items: [
        { id: 'ft1', text: '운동복 상·하의' },
        { id: 'ft2', text: '운동화 (실내용)' },
        { id: 'ft3', text: '스포츠 양말' },
        { id: 'ft4', text: '수영복·수모·수경' },
        { id: 'ft5', text: '방수 파우치·젖은옷 봉투' },
        { id: 'ft6', text: '스포츠 타올·대형 수건' },
        { id: 'ft7', text: '샤워용품 (샴푸·바디워시)' },
        { id: 'ft8', text: '스킨케어·바디로션' },
        { id: 'ft9', text: '개인 물통·텀블러' },
        { id: 'ft10', text: '단백질 쉐이크·에너지젤' },
        { id: 'ft11', text: '운동 장갑·스트랩' },
        { id: 'ft12', text: '무선 이어폰 (충전 확인)' },
        { id: 'ft13', text: '스마트워치·심박계' },
        { id: 'ft14', text: '락커용 자물쇠·동전' },
        { id: 'ft15', text: '머리끈·헤어브러시' }
      ]
    },
    {
      id: 'baby',
      name: '출산·육아',
      items: [
        { id: 'bb1', text: '기저귀 (여분 4~5장)' },
        { id: 'bb2', text: '아기 물티슈' },
        { id: 'bb3', text: '기저귀 방수 매트' },
        { id: 'bb4', text: '기저귀 처리용 비닐백' },
        { id: 'bb5', text: '분유 (스틱·소분통)' },
        { id: 'bb6', text: '보온병 (따뜻한 물)' },
        { id: 'bb7', text: '생수 500ml (식힘용)' },
        { id: 'bb8', text: '젖병·젖꼭지 (여분)' },
        { id: 'bb9', text: '수유가리개·턱받이' },
        { id: 'bb10', text: '이유식·아기 간식·스푼' },
        { id: 'bb11', text: '여벌 옷 (상·하의·내복)' },
        { id: 'bb12', text: '양말·모자·얇은 담요' },
        { id: 'bb13', text: '손수건 (가제 4~5장)' },
        { id: 'bb14', text: '아기 띠·유모차 커버' },
        { id: 'bb15', text: '아기 선크림·보습제' },
        { id: 'bb16', text: '비상 해열제·체온계' },
        { id: 'bb17', text: '쪽쪽이·애착인형' }
      ]
    },
    {
      id: 'pet',
      name: '반려동물',
      items: [
        { id: 'pt1', text: '목줄·하네스·인식표' },
        { id: 'pt2', text: '배변봉투 (여분)' },
        { id: 'pt3', text: '물티슈·휴지' },
        { id: 'pt4', text: '휴대용 물병·접이식 그릇' },
        { id: 'pt5', text: '소형 간식·보상 트릿' },
        { id: 'pt6', text: '이동가방·유모차' },
        { id: 'pt7', text: '방석·애착 담요' },
        { id: 'pt8', text: '발 닦는 타올' },
        { id: 'pt9', text: '진드기·벌레 기피제' },
        { id: 'pt10', text: '동물등록증·접종 수첩' }
      ]
    },
    {
      id: 'moving',
      name: '이사·자취',
      items: [
        { id: 'mv1', text: '계약서·신분증·도장' },
        { id: 'mv2', text: '잔금 이체 한도 확인' },
        { id: 'mv3', text: '전입신고·확정일자 서류' },
        { id: 'mv4', text: '관리비·공과금 정산 내역' },
        { id: 'mv5', text: '열쇠·도어락 비밀번호 확인' },
        { id: 'mv6', text: '줄자·메모지·펜' },
        { id: 'mv7', text: '박스 테이프·칼·가위' },
        { id: 'mv8', text: '물티슈·걸레·빗자루' },
        { id: 'mv9', text: '욕실·주방 세정제' },
        { id: 'mv10', text: '두루마리 휴지·핸드워시' },
        { id: 'mv11', text: '종량제 봉투 (지역 확인)' },
        { id: 'mv12', text: '멀티탭 (3~5구)' },
        { id: 'mv13', text: '공유기·랜선' },
        { id: 'mv14', text: '커튼·침구류' },
        { id: 'mv15', text: '생수 2L·간단한 간식' },
        { id: 'mv16', text: '상비약·구급밴드' }
      ]
    },
    {
      id: 'emergency',
      name: '비상·재난',
      items: [
        { id: 'em1', text: '생수 500ml (1인 3일치)' },
        { id: 'em2', text: '비상식량·통조림·초콜릿' },
        { id: 'em3', text: '캔따개·멀티툴' },
        { id: 'em4', text: '신분증 사본·비상 현금' },
        { id: 'em5', text: '보조배터리·충전 케이블' },
        { id: 'em6', text: '손전등·건전지 (AA/AAA)' },
        { id: 'em7', text: '구급상자 (소독약·붕대·밴드)' },
        { id: 'em8', text: '개인 처방약·진통제' },
        { id: 'em9', text: 'KF94 마스크·물티슈' },
        { id: 'em10', text: '비상용 보온 담요·우비' },
        { id: 'em11', text: '호루라기·작업용 장갑' },
        { id: 'em12', text: '간이 소화기·라이터' }
      ]
    }
  ];
}

export const state = {
  categories: createDefaultCategories(),
  categoriesOrderUpdatedAt: 0,
  activeCategoryId: 'grocery',
  activeCategoryUpdatedAt: 0,
  settingsCategoryId: 'grocery',
  rightItems: [],
  rightItemsOrderUpdatedAt: 0,
  rightItemsClearedAt: 0,
  historyByDate: {},
  tombstones: {},
  updatedAt: 0,
  googleAuth: {
    signedIn: false,
    email: '',
    autoSync: true,
    lastSync: '동기화 대기'
  }
};

let syncUiRefreshListener = null;

export function setSyncUiRefreshListener(fn) {
  syncUiRefreshListener = typeof fn === 'function' ? fn : null;
}

export function formatSyncTime(label) {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} ${label || '동기화됨'}`;
}

export function recordTombstone(key) {
  if (!key) return;
  state.tombstones = pruneTombstones({
    ...state.tombstones,
    [String(key)]: new Date().toISOString()
  });
}

export function getCloudSnapshot() {
  return {
    categories: state.categories,
    categoriesOrderUpdatedAt: state.categoriesOrderUpdatedAt || 0,
    activeCategoryId: state.activeCategoryId,
    activeCategoryUpdatedAt: state.activeCategoryUpdatedAt || 0,
    rightItems: state.rightItems,
    rightItemsOrderUpdatedAt: state.rightItemsOrderUpdatedAt || 0,
    rightItemsClearedAt: state.rightItemsClearedAt || 0,
    historyByDate: state.historyByDate,
    tombstones: pruneTombstones(state.tombstones),
    updatedAt: state.updatedAt || Date.now()
  };
}

export function applyMergedCloudState(merged) {
  if (!merged || typeof merged !== 'object') return;
  if (Array.isArray(merged.categories) && merged.categories.length > 0) {
    state.categories = merged.categories;
  }
  state.categoriesOrderUpdatedAt = Number(merged.categoriesOrderUpdatedAt || 0);
  if (merged.activeCategoryId && state.categories.some((c) => c.id === merged.activeCategoryId)) {
    state.activeCategoryId = merged.activeCategoryId;
  } else {
    state.activeCategoryId = state.categories[0]?.id || 'grocery';
  }
  state.activeCategoryUpdatedAt = Number(merged.activeCategoryUpdatedAt || 0);
  if (!state.categories.some((c) => c.id === state.settingsCategoryId)) {
    state.settingsCategoryId = state.activeCategoryId;
  }
  state.rightItems = Array.isArray(merged.rightItems) ? merged.rightItems : [];
  state.rightItemsOrderUpdatedAt = Number(merged.rightItemsOrderUpdatedAt || 0);
  state.rightItemsClearedAt = Number(merged.rightItemsClearedAt || 0);
  state.historyByDate = merged.historyByDate && typeof merged.historyByDate === 'object' ? merged.historyByDate : {};
  state.tombstones = pruneTombstones(merged.tombstones || {});
  state.updatedAt = Number(merged.updatedAt || Date.now());
  persistLocalState();
}

export function syncAuthStateFromSession() {
  const session = restoreAuthSession();
  if (session && session.email) {
    state.googleAuth.signedIn = true;
    state.googleAuth.email = session.email;
  } else {
    state.googleAuth.signedIn = false;
    state.googleAuth.email = '';
  }
}

export function persistLocalState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        catalogVersion: CATALOG_VERSION,
        categories: state.categories,
        categoriesOrderUpdatedAt: state.categoriesOrderUpdatedAt || 0,
        activeCategoryId: state.activeCategoryId,
        activeCategoryUpdatedAt: state.activeCategoryUpdatedAt || 0,
        rightItems: state.rightItems,
        rightItemsOrderUpdatedAt: state.rightItemsOrderUpdatedAt || 0,
        rightItemsClearedAt: state.rightItemsClearedAt || 0,
        googleAuth: state.googleAuth,
        historyByDate: state.historyByDate,
        tombstones: pruneTombstones(state.tombstones),
        updatedAt: state.updatedAt || Date.now()
      })
    );
  } catch {
    /* ignore storage quota / privacy mode */
  }
}

function mergeDefaultCatalogUpdates() {
  const defaults = createDefaultCategories();
  defaults.forEach((defCat) => {
    if (state.tombstones && state.tombstones[`cat:${defCat.id}`]) return;
    const existingCat = state.categories.find((c) => c.id === defCat.id);
    if (!existingCat) {
      state.categories.push(defCat);
    } else if (Array.isArray(defCat.items)) {
      if (!Array.isArray(existingCat.items)) existingCat.items = [];
      defCat.items.forEach((defItem) => {
        if (state.tombstones && state.tombstones[`item:${defCat.id}:${defItem.id}`]) return;
        const dup = existingCat.items.some(
          (item) => item.id === defItem.id || item.text === defItem.text
        );
        if (!dup) {
          existingCat.items.push(defItem);
        }
      });
    }
  });
}

export function saveState(options = {}) {
  state.updatedAt = Date.now();
  persistLocalState();
  if (options.skipCloud) return;
  if (isSignedIn() && state.googleAuth.autoSync) {
    scheduleCloudPush(getCloudSnapshot, (label) => {
      state.googleAuth.lastSync = formatSyncTime(label);
      persistLocalState();
      if (syncUiRefreshListener) syncUiRefreshListener();
    });
  } else if (isSignedIn()) {
    markCloudDirty();
  }
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && Array.isArray(saved.categories) && saved.categories.length > 0) {
        state.categories = saved.categories;
        state.categoriesOrderUpdatedAt = Number(saved.categoriesOrderUpdatedAt || 0);
        state.activeCategoryUpdatedAt = Number(saved.activeCategoryUpdatedAt || 0);
        state.rightItemsOrderUpdatedAt = Number(saved.rightItemsOrderUpdatedAt || 0);
        state.rightItemsClearedAt = Number(saved.rightItemsClearedAt || 0);
        state.tombstones = pruneTombstones(saved.tombstones || {});
        state.updatedAt = Number(saved.updatedAt || 0);

        if ((Number(saved.catalogVersion) || 1) < CATALOG_VERSION) {
          mergeDefaultCatalogUpdates();
          persistLocalState();
        }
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
    }
  } catch {
    /* ignore corrupt storage */
  }
  syncAuthStateFromSession();
}

export function resetAllDeviceData() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  state.categories = createDefaultCategories();
  state.categoriesOrderUpdatedAt = 0;
  state.activeCategoryId = state.categories[0].id;
  state.activeCategoryUpdatedAt = 0;
  state.settingsCategoryId = state.categories[0].id;
  state.rightItems = [];
  state.rightItemsOrderUpdatedAt = 0;
  state.rightItemsClearedAt = 0;
  state.historyByDate = {};
  state.tombstones = {};
  state.updatedAt = Date.now();
  syncAuthStateFromSession();
  if (!getAuthSession()) {
    state.googleAuth = {
      signedIn: false,
      email: '',
      autoSync: true,
      lastSync: '동기화 대기'
    };
  }
}
