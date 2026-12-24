/**
 * 체크첩 — PWA 설치(원클릭 + 브라우저별 분기 안내), 앱 공유, 수동 업데이트 확인
 */

import { checkForUpdates, clearAllWebCaches } from './app-updater.js';

let deferredPrompt = window.__pwaDeferredInstall || null;

function isStandaloneInstalled() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function detectInstallEnvironment() {
  const ua = navigator.userAgent || '';
  if (/KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|DaumApps/i.test(ua)) {
    return 'inapp';
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Whale/i.test(ua);
    return isSafari ? 'ios-safari' : 'ios-other';
  }
  if (/SamsungBrowser/i.test(ua)) {
    return 'samsung';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

function getInstallGuideContent(env) {
  switch (env) {
    case 'samsung':
      return {
        badge: '삼성 인터넷',
        desc: '삼성 인터넷에서는 메뉴에서 홈 화면에 추가하거나 주소창 우측 다운로드 아이콘으로 설치할 수 있습니다.',
        steps: [
          '1. 화면 우측 하단 메뉴(≡) 버튼을 누릅니다.',
          '2. "현재 페이지 추가" → "홈 화면"을 선택합니다.',
          '3. 주소창 우측에 설치 아이콘(↓)이 보이면 바로 눌러도 설치됩니다.'
        ]
      };
    case 'ios-safari':
      return {
        badge: 'iOS Safari',
        desc: 'iPhone/iPad Safari에서는 공유 메뉴를 통해 홈 화면에 앱으로 추가할 수 있습니다.',
        steps: [
          '1. 브라우저 하단의 공유(□↑) 버튼을 누릅니다.',
          '2. 아래로 스크롤해 "홈 화면에 추가"를 선택합니다.',
          '3. 우측 상단 "추가"를 누르면 홈 화면에 앱이 생성됩니다.'
        ]
      };
    case 'ios-other':
      return {
        badge: 'iOS 다른 브라우저',
        desc: 'iOS에서는 Safari 브라우저에서 열어야 홈 화면에 앱으로 설치할 수 있습니다.',
        steps: [
          '1. 아래 "주소 복사" 버튼을 눌러 링크를 복사합니다.',
          '2. Safari 앱을 열어 주소를 붙여넣고 접속합니다.',
          '3. Safari 하단 공유(□↑) → "홈 화면에 추가"를 눌러 주세요.'
        ]
      };
    case 'inapp':
      return {
        badge: '인앱 브라우저 제한',
        desc: '카카오톡·네이버 등 인앱 브라우저에서는 앱 설치가 제한됩니다. 기본 브라우저로 열어 주세요.',
        steps: [
          '1. 우측 상단 또는 하단의 더보기(⋮ / ⋯) 버튼을 누릅니다.',
          '2. "다른 브라우저로 열기"(Chrome / Safari / 삼성 인터넷)를 선택합니다.',
          '3. 또는 아래 "주소 복사" 후 브라우저에 붙여넣어 설치하세요.'
        ]
      };
    case 'android':
      return {
        badge: 'Android 브라우저',
        desc: '브라우저 메뉴에서 홈 화면에 앱을 바로 추가할 수 있습니다.',
        steps: [
          '1. 브라우저 우측 상단 메뉴(⋮) 버튼을 누릅니다.',
          '2. "앱 설치" 또는 "홈 화면에 추가"를 선택합니다.',
          '3. 안내 팝업에서 "설치"를 누르면 완료됩니다.'
        ]
      };
    default:
      return {
        badge: '데스크톱 브라우저',
        desc: 'Chrome·Edge 등에서는 주소창 우측 설치 아이콘 또는 브라우저 메뉴에서 앱으로 설치할 수 있습니다.',
        steps: [
          '1. 주소창 우측의 설치(모니터+↓) 아이콘을 확인해 주세요.',
          '2. 보이지 않으면 브라우저 우측 상단 메뉴(⋮) → "저장 및 공유" → "페이지 설치"를 선택하세요.',
          '3. 이미 설치된 경우 앱 창에서 바로 실행할 수 있습니다.'
        ]
      };
  }
}

export function initPwaGuide({ showToast, setModalVisible }) {
  const headerInstallBtn = document.getElementById('header-install-btn');
  const manualInstallBtn = document.getElementById('pwa-install-btn');
  const shareBtn = document.getElementById('share-app-btn');
  const manualUpdateBtn = document.getElementById('manual-check-update-btn');
  const clearCacheBtn = document.getElementById('clear-cache-reload-btn');

  const guideModal = document.getElementById('install-guide-modal');
  const guideBadge = document.getElementById('install-guide-env-badge');
  const guideDesc = document.getElementById('install-guide-desc');
  const guideSteps = document.getElementById('install-guide-steps');
  const guideCloseBtn = document.getElementById('close-install-guide-btn');
  const guideOkBtn = document.getElementById('install-guide-ok-btn');
  const guideCopyBtn = document.getElementById('install-guide-copy-btn');

  function syncInstallButtons() {
    const installed = isStandaloneInstalled();
    if (headerInstallBtn) headerInstallBtn.hidden = installed;
    if (manualInstallBtn) manualInstallBtn.hidden = installed;
  }

  function openInstallGuideModal() {
    if (!guideModal) return;
    const env = detectInstallEnvironment();
    const info = getInstallGuideContent(env);
    if (guideBadge) guideBadge.textContent = info.badge;
    if (guideDesc) guideDesc.textContent = info.desc;
    if (guideSteps) {
      guideSteps.innerHTML = '';
      info.steps.forEach((stepText) => {
        const li = document.createElement('li');
        li.textContent = stepText;
        guideSteps.appendChild(li);
      });
    }
    if (setModalVisible) {
      setModalVisible(guideModal, true);
    } else {
      guideModal.hidden = false;
    }
  }

  function closeInstallGuideModal() {
    if (!guideModal) return;
    if (setModalVisible) {
      setModalVisible(guideModal, false);
    } else {
      guideModal.hidden = true;
    }
  }

  async function handleInstallClick() {
    const promptEvent = deferredPrompt || window.__pwaDeferredInstall;
    if (promptEvent) {
      try {
        promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        deferredPrompt = null;
        window.__pwaDeferredInstall = null;
        if (outcome === 'accepted') {
          if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', async () => {
      await clearAllWebCaches();
      if ('serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update()));
        } catch {
          /* ignore */
        }
      }
      window.location.reload();
    });
  }

  syncInstallButtons();
        }
        return;
      } catch {
        /* fallback to manual guide */
      }
    }
    openInstallGuideModal();
  }

  window.addEventListener('pwa-install-ready', () => {
    deferredPrompt = window.__pwaDeferredInstall || null;
    if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', async () => {
      await clearAllWebCaches();
      if ('serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update()));
        } catch {
          /* ignore */
        }
      }
      window.location.reload();
    });
  }

  syncInstallButtons();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    window.__pwaDeferredInstall = e;
    if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', async () => {
      await clearAllWebCaches();
      if ('serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update()));
        } catch {
          /* ignore */
        }
      }
      window.location.reload();
    });
  }

  syncInstallButtons();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    window.__pwaDeferredInstall = null;
    if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', async () => {
      await clearAllWebCaches();
      if ('serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update()));
        } catch {
          /* ignore */
        }
      }
      window.location.reload();
    });
  }

  syncInstallButtons();
    closeInstallGuideModal();
    showToast('홈 화면에 체크첩이 설치되었습니다.');
  });

  if (headerInstallBtn) {
    headerInstallBtn.addEventListener('click', handleInstallClick);
  }
  if (manualInstallBtn) {
    manualInstallBtn.addEventListener('click', handleInstallClick);
  }
  if (guideCloseBtn) {
    guideCloseBtn.addEventListener('click', closeInstallGuideModal);
  }
  if (guideOkBtn) {
    guideOkBtn.addEventListener('click', closeInstallGuideModal);
  }
  if (guideCopyBtn) {
    guideCopyBtn.addEventListener('click', async () => {
      const url = window.location.origin + window.location.pathname;
      try {
        await navigator.clipboard.writeText(url);
        showToast('앱 주소가 복사되었습니다.');
      } catch {
        showToast('주소창의 링크를 직접 복사해 주세요.');
      }
    });
  }

  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      const shareData = {
        title: '체크첩 — 좌우 분할 체크리스트',
        text: '장보기·여행·입원 준비물을 왼쪽에서 골라 담고 오른쪽에서 체크하는 체크첩을 써보세요.',
        url: window.location.origin + window.location.pathname
      };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareData.url);
        showToast('앱 링크가 복사되었습니다.');
      } catch {
        showToast('브라우저 주소창의 링크를 공유해 주세요.');
      }
    });
  }

  if (manualUpdateBtn) {
    manualUpdateBtn.addEventListener('click', async () => {
      const result = await checkForUpdates(true);
      if (result.updated) {
        showToast(`새 버전(빌드 ${result.nextBuild})이 확인되었습니다.`);
      } else if (result.reason === 'fetch_failed') {
        showToast('네트워크 연결을 확인해 주세요.');
      } else {
        showToast('현재 최신 버전입니다.');
      }
    });
  }

  if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', async () => {
      await clearAllWebCaches();
      if ('serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update()));
        } catch {
          /* ignore */
        }
      }
      window.location.reload();
    });
  }

  syncInstallButtons();
}
