/**
 * 체크첩 — PWA 설치 안내, 앱 공유, 수동 업데이트 확인
 */

import { checkForUpdates } from './app-updater.js';

let deferredPrompt = null;

export function initPwaGuide({ showToast }) {
  const installBtn = document.getElementById('pwa-install-btn');
  const shareBtn = document.getElementById('share-app-btn');
  const manualUpdateBtn = document.getElementById('manual-check-update-btn');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
    showToast('홈 화면에 체크첩이 설치되었습니다.');
  });

  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (outcome === 'accepted') {
        installBtn.hidden = true;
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
}
