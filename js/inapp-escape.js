/**
 * 체크첩 — 카카오톡 등 인앱 브라우저 감지 및 권장(외부) 브라우저 자동 실행
 * - Android: Chrome Intent 스킴으로 자동 전환
 * - iOS KakaoTalk: kakaotalk://web/openExternal 스킴으로 Safari 등 기본 브라우저 자동 실행
 */

const INAPP_REDIRECT_KEY = 'chk_inapp_auto_redirected_v1';

export function detectInAppEnv() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  const platform = (typeof navigator !== 'undefined' && navigator.platform) || '';
  const maxTouchPoints = (typeof navigator !== 'undefined' && navigator.maxTouchPoints) || 0;

  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isKakao = /KAKAOTALK/i.test(ua);
  const isInstagram = /Instagram/i.test(ua);
  const isThreads = /Barcelona|Threads/i.test(ua);
  const isNaver = /NAVER\(inapp|NAVER\(/i.test(ua);
  const isLine = /Line\//i.test(ua);
  const isOtherInApp =
    /daumapps|FBAN|FBAV|FB_IAB|twitter|tiktok|bytedancewebview|musically|band\/|karrot|daangn|telegram/i.test(ua) ||
    /;\s*wv\)/i.test(ua);
  const isInApp = isKakao || isInstagram || isThreads || isNaver || isLine || isOtherInApp;
  const isStandalone =
    (typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    (typeof navigator !== 'undefined' && navigator.standalone === true);

  return {
    isIOS,
    isAndroid,
    isKakao,
    isInApp,
    isStandalone
  };
}

export function getExternalBrowserHref(currentUrl, env = detectInAppEnv()) {
  try {
    const parsed = new URL(currentUrl);
    if (env.isAndroid) {
      const scheme = parsed.protocol.replace(':', '') || 'https';
      const withoutScheme = currentUrl.replace(/^https?:\/\//i, '');
      return `intent://${withoutScheme}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(currentUrl)};end`;
    }
    if (env.isIOS && env.isKakao) {
      return `kakaotalk://web/openExternal?url=${encodeURIComponent(currentUrl)}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function autoEscapeInAppBrowser(env = detectInAppEnv()) {
  if (typeof window === 'undefined') return false;
  if (!env.isInApp || env.isStandalone) return false;
  const target = getExternalBrowserHref(window.location.href, env);
  if (!target) return false;
  try {
    if (window.sessionStorage.getItem(INAPP_REDIRECT_KEY) === '1') return false;
    window.sessionStorage.setItem(INAPP_REDIRECT_KEY, '1');
  } catch {
    /* ignore storage errors in restricted WebViews */
  }
  window.location.href = target;
  return true;
}

export function initInAppEscape({ showToast } = {}) {
  const env = detectInAppEnv();
  if (!env.isInApp || env.isStandalone) return;

  const banner = document.getElementById('inapp-banner');
  const descEl = document.getElementById('inapp-banner-desc');
  const openBtn = document.getElementById('inapp-open-btn');
  const copyBtn = document.getElementById('inapp-copy-btn');
  const closeBtn = document.getElementById('inapp-close-btn');

  if (banner) {
    if (descEl) {
      descEl.textContent = env.isIOS
        ? '카카오톡 등 인앱 브라우저에서는 로그인·앱 설치가 제한될 수 있습니다. Safari에서 열어 주세요.'
        : '카카오톡 등 인앱 브라우저에서는 로그인·앱 설치가 제한될 수 있습니다. Chrome 브라우저에서 열어 주세요.';
    }

    const externalHref = getExternalBrowserHref(window.location.href, env);
    if (openBtn) {
      if (externalHref) {
        openBtn.hidden = false;
        openBtn.addEventListener('click', () => {
          window.location.href = externalHref;
        });
      } else {
        openBtn.hidden = true;
      }
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(window.location.href);
            if (showToast) showToast('주소가 복사되었습니다.');
          }
        } catch {
          if (showToast) showToast('주소를 직접 복사해 주세요.');
        }
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        banner.hidden = true;
      });
    }

    banner.hidden = false;
  }

  // 세션당 1회 권장 브라우저(Android Chrome / iOS Safari) 자동 실행
  autoEscapeInAppBrowser(env);
}
