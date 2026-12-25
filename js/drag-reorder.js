/**
 * 체크첩 — 길게 눌러 순서 변경 (터치 / 마우스 280ms 롱프레스 드래그 앤 드롭)
 */

const HOLD_DELAY_MS = 280;
const MOVE_CANCEL_PX = 8;
const AUTO_SCROLL_EDGE_PX = 36;
const AUTO_SCROLL_STEP_PX = 8;

/**
 * 컨테이너 내 항목들에 길게 눌러 위아래 순서 변경 기능을 연결한다.
 * @param {object} options
 * @param {HTMLElement} options.container - 스크롤 가능한 목록 컨테이너
 * @param {string} options.itemSelector - 정렬 가능한 각 항목 셀렉터 (data-item-id 속성 필수)
 * @param {string} [options.handleSelector] - 즉시 드래그를 시작할 핸들 셀렉터(선택)
 * @param {number} [options.holdMs=280] - 롱프레스 인식 시간(ms)
 * @param {(orderedIds: string[]) => void} options.onReorder - 순서 변경 확정 콜백
 */
export function enableLongPressReorder({
  container,
  itemSelector,
  handleSelector,
  holdMs = HOLD_DELAY_MS,
  onReorder
}) {
  if (!container || typeof onReorder !== 'function') return () => {};

  let holdTimer = null;
  let activePointerId = null;
  let sourceEl = null;
  let floatingEl = null;
  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let latestClientY = 0;
  let grabOffsetY = 0;
  let initialOrder = [];
  let suppressClickUntil = 0;
  let scrollRafId = null;

  function clearHoldTimer() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function stopAutoScroll() {
    if (scrollRafId) {
      cancelAnimationFrame(scrollRafId);
      scrollRafId = null;
    }
  }

  function getOrderedIds() {
    return Array.from(container.querySelectorAll(itemSelector))
      .map((el) => el.getAttribute('data-item-id'))
      .filter(Boolean);
  }

  function updateFloatingPosition(clientY) {
    if (!floatingEl) return;
    const rect = container.getBoundingClientRect();
    const minTop = Math.max(8, rect.top - 12);
    const maxTop = Math.min(window.innerHeight - floatingEl.offsetHeight - 8, rect.bottom - floatingEl.offsetHeight + 12);
    const nextTop = Math.min(Math.max(clientY - grabOffsetY, minTop), Math.max(minTop, maxTop));
    floatingEl.style.top = `${nextTop}px`;
  }

  function swapWithTargetAtY(clientY) {
    if (!sourceEl) return;
    const siblings = Array.from(container.querySelectorAll(itemSelector)).filter((el) => el !== sourceEl);
    for (const target of siblings) {
      const rect = target.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const sourceIndex = Array.prototype.indexOf.call(container.children, sourceEl);
      const targetIndex = Array.prototype.indexOf.call(container.children, target);
      if (sourceIndex < targetIndex && clientY > midY) {
        container.insertBefore(sourceEl, target.nextSibling);
        break;
      }
      if (sourceIndex > targetIndex && clientY < midY) {
        container.insertBefore(sourceEl, target);
        break;
      }
    }
  }

  function runAutoScroll() {
    if (!isDragging) {
      scrollRafId = null;
      return;
    }
    const rect = container.getBoundingClientRect();
    const canScrollContainer = container.scrollHeight > container.clientHeight + 1;
    let scrolled = false;
    if (canScrollContainer) {
      if (latestClientY < rect.top + AUTO_SCROLL_EDGE_PX && container.scrollTop > 0) {
        container.scrollTop -= AUTO_SCROLL_STEP_PX;
        scrolled = true;
      } else if (
        latestClientY > rect.bottom - AUTO_SCROLL_EDGE_PX &&
        container.scrollTop + container.clientHeight < container.scrollHeight
      ) {
        container.scrollTop += AUTO_SCROLL_STEP_PX;
        scrolled = true;
      }
    } else {
      if (latestClientY < 64 && window.scrollY > 0) {
        window.scrollBy(0, -AUTO_SCROLL_STEP_PX);
        scrolled = true;
      } else if (
        latestClientY > window.innerHeight - 64 &&
        window.scrollY + window.innerHeight < document.documentElement.scrollHeight
      ) {
        window.scrollBy(0, AUTO_SCROLL_STEP_PX);
        scrolled = true;
      }
    }
    if (scrolled) {
      swapWithTargetAtY(latestClientY);
    }
    scrollRafId = requestAnimationFrame(runAutoScroll);
  }

  function startDrag() {
    if (!sourceEl) return;
    isDragging = true;
    suppressClickUntil = Date.now() + 400;
    initialOrder = getOrderedIds();

    const rect = sourceEl.getBoundingClientRect();
    grabOffsetY = latestClientY - rect.top;

    floatingEl = sourceEl.cloneNode(true);
    floatingEl.removeAttribute('id');
    floatingEl.classList.add('reorder-floating');
    floatingEl.style.left = `${rect.left}px`;
    floatingEl.style.top = `${rect.top}px`;
    floatingEl.style.width = `${rect.width}px`;
    floatingEl.style.height = `${rect.height}px`;
    document.body.appendChild(floatingEl);

    sourceEl.classList.add('reorder-placeholder');

    if (navigator.vibrate) {
      try {
        navigator.vibrate(15);
      } catch (_) {}
    }

    stopAutoScroll();
    scrollRafId = requestAnimationFrame(runAutoScroll);
  }

  function finishDrag(commit) {
    clearHoldTimer();
    stopAutoScroll();

    if (floatingEl) {
      floatingEl.remove();
      floatingEl = null;
    }

    if (sourceEl) {
      sourceEl.classList.remove('reorder-placeholder');
    }

    if (isDragging) {
      suppressClickUntil = Date.now() + 400;
      if (commit) {
        const nextOrder = getOrderedIds();
        const changed =
          nextOrder.length === initialOrder.length &&
          nextOrder.some((id, idx) => id !== initialOrder[idx]);
        if (changed) {
          onReorder(nextOrder);
        }
      }
    }

    isDragging = false;
    activePointerId = null;
    sourceEl = null;
    initialOrder = [];
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('[data-no-drag]')) return;

    const itemEl = e.target.closest(itemSelector);
    if (!itemEl || !container.contains(itemEl)) return;
    if (container.querySelectorAll(itemSelector).length < 2) return;

    clearHoldTimer();
    activePointerId = e.pointerId;
    sourceEl = itemEl;
    startX = e.clientX;
    startY = e.clientY;
    latestClientY = e.clientY;
    isDragging = false;

    const isHandle = !!(handleSelector && e.target.closest(handleSelector));
    if (isHandle) {
      e.preventDefault();
      startDrag();
      return;
    }

    holdTimer = setTimeout(() => {
      holdTimer = null;
      startDrag();
    }, holdMs);
  }

  function onPointerMove(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    latestClientY = e.clientY;

    if (!isDragging) {
      const dx = Math.abs(e.clientX - startX);
      const dy = Math.abs(e.clientY - startY);
      if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
        clearHoldTimer();
        activePointerId = null;
        sourceEl = null;
      }
      return;
    }

    e.preventDefault();
    updateFloatingPosition(e.clientY);
    swapWithTargetAtY(e.clientY);
  }

  function onPointerUp(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    finishDrag(true);
  }

  function onPointerCancel(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    finishDrag(false);
  }

  function onTouchMove(e) {
    if (isDragging) {
      e.preventDefault();
    }
  }

  function onClickCapture(e) {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onContextMenu(e) {
    if (isDragging || Date.now() < suppressClickUntil) {
      e.preventDefault();
    }
  }

  container.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  container.addEventListener('touchmove', onTouchMove, { passive: false });
  container.addEventListener('click', onClickCapture, true);
  container.addEventListener('contextmenu', onContextMenu);

  return () => {
    finishDrag(false);
    container.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    container.removeEventListener('touchmove', onTouchMove);
    container.removeEventListener('click', onClickCapture, true);
    container.removeEventListener('contextmenu', onContextMenu);
  };
}
