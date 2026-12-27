/**
 * 체크첩 (chk.uxpwa.com) — 메인 엔트리 및 화면 오케스트레이터
 */

import {
  state,
  loadState,
  saveState,
  recordTombstone,
  getCloudSnapshot,
  applyMergedCloudState,
  formatSyncTime,
  setSyncUiRefreshListener
} from './storage.js';
import {
  isSignedIn,
  consumeJustSignedInFlag,
  syncChecklistWithCloud,
  shouldRunVisibilitySync
} from './cloud-sync.js';
import { createCalendarController } from './calendar.js';
import { createSettingsController } from './settings.js';
import { initAppUpdater } from './app-updater.js';
import { initPwaGuide } from './pwa-guide.js';
import { initInAppEscape } from './inapp-escape.js';
import { enableLongPressReorder } from './drag-reorder.js';

(function () {
  // iOS Safari 등 SPA 스크롤 복원 수동 제어 (전역 지침 6)
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }

  // iOS 10+ Safari 핀치 줌 차단 (전역 지침 6)
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
    document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
  });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  loadState();

  const mobileTabsEl = document.getElementById('mobile-category-tabs');
  const desktopTabsEl = document.getElementById('desktop-category-tabs');
  const catalogEl = document.getElementById('mobile-catalog-list');
  const rightEl = document.getElementById('mobile-right-list');
  const emptyEl = document.getElementById('mobile-empty-state');

  const viewHome = document.getElementById('view-home');
  const viewSettings = document.getElementById('view-settings');
  const viewManual = document.getElementById('view-manual');
  const viewCalendar = document.getElementById('view-calendar');
  const viewHistoryDetail = document.getElementById('view-history-detail');

  const navSettingsBtn = document.getElementById('mobile-settings-btn');
  const navManualBtn = document.getElementById('mobile-manual-btn');
  const navCalendarBtn = document.getElementById('mobile-calendar-btn');
  const navHomeBtn = document.getElementById('mobile-home-btn');
  const homeSyncBtn = document.getElementById('home-sync-btn');
  const homeSyncIcon = document.getElementById('home-sync-icon');

  const confirmModal = document.getElementById('confirm-modal');
  const confirmTitleEl = document.getElementById('confirm-modal-title');
  const confirmMsgEl = document.getElementById('confirm-modal-message');
  const confirmOkBtn = document.getElementById('confirm-ok-btn');
  const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
  const mobileToast = document.getElementById('mobile-toast');

  let pendingConfirmAction = null;
  let toastTimer = null;
  let currentPage = 'home';
  let savedHomeScrollY = 0;
  let lastAddedRightItemId = null;

  function syncModalScrollLock() {
    const openModals = document.querySelectorAll('.modal-backdrop:not([hidden])');
    const isLocked = openModals.length > 0;
    document.documentElement.classList.toggle('modal-open', isLocked);
    document.body.classList.toggle('modal-open', isLocked);
  }

  function setModalVisible(modalEl, visible) {
    if (!modalEl) return;
    modalEl.hidden = !visible;
    syncModalScrollLock();
  }

  function showToast(msg) {
    if (!mobileToast) return;
    mobileToast.textContent = msg;
    mobileToast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      mobileToast.hidden = true;
    }, 2200);
  }

  function openConfirm({ title, message, okLabel, onConfirm }) {
    if (!confirmModal) return;
    if (confirmTitleEl) confirmTitleEl.textContent = title || '정말 삭제할까요?';
    if (confirmMsgEl) confirmMsgEl.textContent = message || '';
    if (confirmOkBtn) confirmOkBtn.textContent = okLabel || '삭제';
    pendingConfirmAction = onConfirm;
    setModalVisible(confirmModal, true);
  }

  if (confirmCancelBtn) {
    confirmCancelBtn.addEventListener('click', () => {
      pendingConfirmAction = null;
      setModalVisible(confirmModal, false);
    });
  }
  if (confirmOkBtn) {
    confirmOkBtn.addEventListener('click', () => {
      const action = pendingConfirmAction;
      pendingConfirmAction = null;
      setModalVisible(confirmModal, false);
      if (typeof action === 'function') action();
    });
  }

  function isAdded(id) {
    return state.rightItems.some((item) => item.id === id);
  }

  function renderTabsContainer(container) {
    if (!container) return;
    container.innerHTML = '';
    state.categories.forEach((cat) => {
      const active = cat.id === state.activeCategoryId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.className = active
        ? 'px-3 py-1 lg:px-3.5 lg:py-1.5 rounded-full bg-light-primary text-light-on-primary border-[1.5px] border-light-primary font-label text-label-md shrink-0 transition-colors'
        : 'px-3 py-1 lg:px-3.5 lg:py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface-variant border-[1.5px] border-light-outline-variant hover:border-light-primary font-label text-label-md shrink-0 transition-colors';
      btn.textContent = cat.name;
      btn.addEventListener('click', () => {
        state.activeCategoryId = cat.id;
        state.activeCategoryUpdatedAt = Date.now();
        saveState();
        renderTabs();
        renderCatalog();
      });
      container.appendChild(btn);
    });
  }

  function renderTabs() {
    renderTabsContainer(mobileTabsEl);
    renderTabsContainer(desktopTabsEl);
  }

  function renderCatalog() {
    const cat = state.categories.find((c) => c.id === state.activeCategoryId);
    const countEl = document.getElementById('mobile-catalog-count');
    if (!cat || !catalogEl) return;
    if (countEl) countEl.textContent = String(cat.items.length);
    catalogEl.innerHTML = '';

    cat.items.forEach((item) => {
      const added = isAdded(item.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-item-id', item.id);
      if (added) {
        btn.setAttribute('aria-disabled', 'true');
      }
      btn.className = added
        ? 'reorder-item w-full text-left px-2.5 py-2 lg:px-3.5 lg:py-3 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container text-light-on-surface-variant opacity-55 flex items-center justify-between gap-1 cursor-default'
        : 'reorder-item w-full text-left px-2.5 py-2 lg:px-3.5 lg:py-3 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary flex items-center justify-between gap-1 cursor-pointer transition-colors';

      const span = document.createElement('span');
      span.setAttribute('data-design-text-token', 'body-md');
      span.className = 'font-body text-body-md leading-snug min-w-0 text-wrap-anywhere';
      span.textContent = item.text;
      btn.appendChild(span);

      if (added) {
        const check = document.createElement('span');
        check.className = 'material-symbols-outlined text-[15px] text-light-primary shrink-0';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = 'check';
        btn.appendChild(check);
      } else {
        btn.addEventListener('click', () => flyToRight(btn, item));
      }

      catalogEl.appendChild(btn);
    });
  }

  function flyToRight(sourceEl, item) {
    if (!rightEl || !emptyEl) return;
    const srcRect = sourceEl.getBoundingClientRect();
    const lastRow = rightEl.lastElementChild;
    const targetContainer = rightEl.hidden ? emptyEl : rightEl;
    const containerRect = targetContainer.getBoundingClientRect();
    const destX = containerRect.left;
    const rawDestY = !rightEl.hidden && lastRow ? lastRow.getBoundingClientRect().bottom + 6 : containerRect.top;
    const maxDestY = Math.max(containerRect.top, containerRect.bottom - 38);
    const destY = Math.min(Math.max(rawDestY, containerRect.top), maxDestY);

    const ghost = document.createElement('div');
    ghost.className =
      'fixed z-50 pointer-events-none px-2.5 py-2 rounded border-[1.5px] border-light-primary bg-light-surface-container-lowest font-body text-body-md text-light-on-surface';
    ghost.style.left = `${srcRect.left}px`;
    ghost.style.top = `${srcRect.top}px`;
    ghost.style.width = `${srcRect.width}px`;
    ghost.style.willChange = 'transform, opacity';
    ghost.style.transform = 'translate3d(0, 0, 0)';
    ghost.textContent = item.text;
    document.body.appendChild(ghost);
    // iOS Safari에서 첫 프레임이 중간 지점부터 그려지지 않도록 초기 레이아웃 확정
    void ghost.offsetWidth;

    const dx = destX - srcRect.left;
    const dy = destY - srcRect.top;
    if (typeof ghost.animate === 'function') {
      ghost.animate(
        [
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
          { transform: `translate3d(${dx}px, ${dy}px, 0)`, opacity: 0.85 },
        ],
        {
          duration: 280,
          easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
          fill: 'forwards',
        }
      );
    } else {
      ghost.style.transition = 'transform 280ms cubic-bezier(0.22, 0.61, 0.36, 1), opacity 280ms ease-out';
      requestAnimationFrame(() => {
        ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        ghost.style.opacity = '0.85';
      });
    }

    setTimeout(() => {
      ghost.remove();
      if (!isAdded(item.id)) {
        const nowMs = Date.now();
        state.rightItems.push({ id: item.id, text: item.text, checked: false, updatedAt: nowMs });
        state.rightItemsOrderUpdatedAt = nowMs;
        lastAddedRightItemId = item.id;
        saveState();
        renderCatalog();
        renderRight(item.id);
        rightEl.scrollTop = rightEl.scrollHeight;
      }
    }, 290);
  }

  function renderRight(newId) {
    const total = state.rightItems.length;
    const done = state.rightItems.filter((i) => i.checked).length;
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);

    const pctEl = document.getElementById('mobile-percent');
    const ratioEl = document.getElementById('mobile-ratio');
    const barEl = document.getElementById('mobile-progress-bar');
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (ratioEl) ratioEl.textContent = `${done}/${total}`;
    if (barEl) barEl.style.width = `${pct}%`;

    document.querySelectorAll('.quick-count-btn').forEach((btn) => {
      btn.classList.toggle('opacity-50', total === 0);
    });

    if (!rightEl || !emptyEl) return;

    if (total === 0) {
      rightEl.hidden = true;
      emptyEl.hidden = false;
      rightEl.innerHTML = '';
      return;
    }

    rightEl.hidden = false;
    emptyEl.hidden = true;
    rightEl.innerHTML = '';

    state.rightItems.forEach((entry) => {
      const row = document.createElement('div');
      row.setAttribute('data-item-id', entry.id);
      const rowBase = entry.checked
        ? 'reorder-item px-2 py-2 lg:px-3.5 lg:py-3 rounded border-[1.5px] border-light-primary bg-light-surface-variant flex items-center justify-between gap-1 transition-colors'
        : 'reorder-item px-2 py-2 lg:px-3.5 lg:py-3 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary flex items-center justify-between gap-1 transition-colors';
      row.className = rowBase + (entry.id === newId ? ' animate-row-enter' : '');

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.setAttribute('aria-pressed', entry.checked ? 'true' : 'false');
      toggleBtn.className = 'flex-1 flex items-center justify-between gap-1.5 text-left cursor-pointer min-w-0';
      toggleBtn.addEventListener('click', () => {
        entry.checked = !entry.checked;
        entry.updatedAt = Date.now();
        saveState();
        renderRight(null);
      });

      const textSpan = document.createElement('span');
      textSpan.setAttribute('data-design-text-token', 'body-md');
      textSpan.className = entry.checked
        ? 'font-body text-body-md text-light-primary font-medium line-through leading-snug flex-1 min-w-0 text-wrap-anywhere'
        : 'font-body text-body-md text-light-on-surface leading-snug flex-1 min-w-0 text-wrap-anywhere';
      textSpan.textContent = entry.text;

      toggleBtn.appendChild(textSpan);

      if (Number(entry.count) > 0) {
        const countBadge = document.createElement('span');
        countBadge.className =
          'px-1.5 py-0.5 rounded bg-light-primary/10 text-light-primary font-mono text-label-sm tabular-nums shrink-0';
        countBadge.textContent = `${entry.count}개`;
        toggleBtn.appendChild(countBadge);
      }

      const del = document.createElement('button');
      del.type = 'button';
      del.setAttribute('data-no-drag', 'true');
      del.setAttribute('aria-label', `${entry.text} 빼기`);
      del.className =
        'w-6 h-6 rounded flex items-center justify-center text-light-on-surface-variant hover:text-light-error shrink-0';
      del.innerHTML = '<span class="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>';
      del.addEventListener('click', () => {
        recordTombstone(`right:${entry.id}`);
        state.rightItems = state.rightItems.filter((i) => i.id !== entry.id);
        if (lastAddedRightItemId === entry.id) lastAddedRightItemId = null;
        saveState();
        renderCatalog();
        renderRight(null);
      });

      row.appendChild(toggleBtn);
      row.appendChild(del);
      rightEl.appendChild(row);
    });
  }

  function renderHome() {
    renderTabs();
    renderCatalog();
    renderRight(null);
  }

  function updateNavHighlight(page) {
    const inactiveClass =
      'flex flex-col items-center justify-center gap-0.5 py-2 px-0.5 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary transition-colors';
    const activeClass =
      'flex flex-col items-center justify-center gap-0.5 py-2 px-0.5 rounded border-[1.5px] border-light-primary bg-light-surface-container-low text-light-primary transition-colors';
    if (navSettingsBtn) navSettingsBtn.className = page === 'settings' ? activeClass : inactiveClass;
    if (navManualBtn) navManualBtn.className = page === 'manual' ? activeClass : inactiveClass;
    if (navCalendarBtn) {
      navCalendarBtn.className = page === 'calendar' || page === 'history' ? activeClass : inactiveClass;
    }
    if (navHomeBtn) navHomeBtn.className = page === 'home' ? activeClass : inactiveClass;
  }

  let calendarCtrl = null;
  let settingsCtrl = null;

  function showPage(page, syncHash) {
    if (currentPage === 'home' && page !== 'home') {
      savedHomeScrollY = window.scrollY;
    }
    currentPage = page;
    document.body.classList.toggle('is-home-page', page === 'home');

    if (viewHome) viewHome.hidden = page !== 'home';
    if (viewSettings) viewSettings.hidden = page !== 'settings';
    if (viewManual) viewManual.hidden = page !== 'manual';
    if (viewCalendar) viewCalendar.hidden = page !== 'calendar';
    if (viewHistoryDetail) viewHistoryDetail.hidden = page !== 'history';
    updateNavHighlight(page);

    if (page === 'settings' && settingsCtrl) {
      state.settingsCategoryId = state.activeCategoryId;
      settingsCtrl.renderSettingsPage();
    }
    if (page === 'calendar' && calendarCtrl) {
      calendarCtrl.renderCalendar();
    }
    if (page === 'manual') {
      const manualUrl = `${window.location.origin}/#/manual`;
      const urlDisp = document.getElementById('manual-url-display');
      const extLink = document.getElementById('manual-external-link');
      if (urlDisp) urlDisp.textContent = manualUrl;
      if (extLink) extLink.href = manualUrl;
    }

    if (page === 'home') {
      updateHomeSyncButton();
      requestAnimationFrame(() => window.scrollTo(0, savedHomeScrollY));
    } else {
      window.scrollTo(0, 0);
    }

    if (syncHash) {
      if (page === 'manual') {
        window.location.hash = '#/manual';
      } else if (page === 'settings') {
        window.location.hash = '#/settings';
      } else if (page === 'calendar') {
        window.location.hash = '#/calendar';
      } else if (window.location.hash) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }

  calendarCtrl = createCalendarController({
    showPage,
    showToast,
    openConfirm,
    setModalVisible,
    renderHome
  });

  settingsCtrl = createSettingsController({
    openConfirm,
    setModalVisible,
    showToast,
    renderHome,
    renderCalendar: calendarCtrl.renderCalendar
  });

  calendarCtrl.bindEvents();
  settingsCtrl.bindEvents();

  function reorderByIds(list, orderedIds) {
    const byId = new Map(list.map((item) => [item.id, item]));
    const reordered = orderedIds.map((id) => byId.get(id)).filter(Boolean);
    const seen = new Set(reordered.map((item) => item.id));
    list.forEach((item) => {
      if (!seen.has(item.id)) reordered.push(item);
    });
    return reordered;
  }

  enableLongPressReorder({
    container: catalogEl,
    itemSelector: '[data-item-id]',
    holdMs: 280,
    onReorder: (orderedIds) => {
      const cat = state.categories.find((c) => c.id === state.activeCategoryId);
      if (!cat) return;
      cat.items = reorderByIds(cat.items, orderedIds);
      cat.itemsOrderUpdatedAt = Date.now();
      saveState();
      renderCatalog();
    }
  });

  // 챙길 목록 항목 길게 눌러 수량 조절 모달
  const itemCountModal = document.getElementById('item-count-modal');
  const itemCountTitleEl = document.getElementById('item-count-modal-title');
  const itemCountValueEl = document.getElementById('item-count-value');
  const closeItemCountModalBtn = document.getElementById('close-item-count-modal');
  const itemCountDoneBtn = document.getElementById('item-count-done-btn');
  const itemCountResetBtn = document.getElementById('item-count-reset-btn');
  let activeCountItemId = null;

  function syncItemCountModalValue() {
    if (!itemCountValueEl) return;
    const entry = state.rightItems.find((i) => i.id === activeCountItemId);
    const count = entry ? Number(entry.count) || 0 : 0;
    itemCountValueEl.textContent = `${count}개`;
  }

  function openItemCountModal(itemId) {
    const entry = state.rightItems.find((i) => i.id === itemId);
    if (!entry || !itemCountModal) return;
    if (window.getSelection) {
      try {
        window.getSelection().removeAllRanges();
      } catch (_) {}
    }
    activeCountItemId = entry.id;
    if (itemCountTitleEl) itemCountTitleEl.textContent = entry.text;
    syncItemCountModalValue();
    setModalVisible(itemCountModal, true);
  }

  function closeItemCountModal() {
    activeCountItemId = null;
    setModalVisible(itemCountModal, false);
  }

  if (closeItemCountModalBtn) {
    closeItemCountModalBtn.addEventListener('click', closeItemCountModal);
  }
  if (itemCountDoneBtn) {
    itemCountDoneBtn.addEventListener('click', closeItemCountModal);
  }
  if (itemCountResetBtn) {
    itemCountResetBtn.addEventListener('click', () => {
      const entry = state.rightItems.find((i) => i.id === activeCountItemId);
      if (!entry) return;
      entry.count = 0;
      entry.updatedAt = Date.now();
      saveState();
      syncItemCountModalValue();
      renderRight(null);
    });
  }

  document.querySelectorAll('.item-count-delta-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.getAttribute('data-item-count-delta')) || 0;
      if (!delta) return;
      const entry = state.rightItems.find((i) => i.id === activeCountItemId);
      if (!entry) return;
      const nextCount = Math.max(0, (Number(entry.count) || 0) + delta);
      entry.count = nextCount;
      entry.updatedAt = Date.now();
      saveState();
      syncItemCountModalValue();
      renderRight(null);
    });
  });

  if (rightEl) {
    let holdTimer = null;
    let activePointerId = null;
    let isLongPressHolding = false;
    let startX = 0;
    let startY = 0;
    let suppressClickUntil = 0;

    const clearHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      activePointerId = null;
      isLongPressHolding = false;
    };

    rightEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('[data-no-drag]')) return;
      const itemEl = e.target.closest('[data-item-id]');
      if (!itemEl || !rightEl.contains(itemEl)) return;
      const itemId = itemEl.getAttribute('data-item-id');
      if (!itemId) return;

      clearHold();
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;

      holdTimer = setTimeout(() => {
        holdTimer = null;
        isLongPressHolding = true;
        suppressClickUntil = Date.now() + 600;
        if (navigator.vibrate) {
          try {
            navigator.vibrate(15);
          } catch (_) {}
        }
        openItemCountModal(itemId);
      }, 280);
    });

    window.addEventListener('pointermove', (e) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      if (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8) {
        clearHold();
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (activePointerId !== null && e.pointerId === activePointerId) {
        if (isLongPressHolding) {
          suppressClickUntil = Date.now() + 450;
        }
        clearHold();
      }
    });

    window.addEventListener('pointercancel', (e) => {
      if (activePointerId !== null && e.pointerId === activePointerId) {
        clearHold();
      }
    });

    rightEl.addEventListener(
      'click',
      (e) => {
        if (Date.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    rightEl.addEventListener('selectstart', (e) => {
      e.preventDefault();
    });

    rightEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    if (itemCountModal) {
      itemCountModal.addEventListener('selectstart', (e) => e.preventDefault());
      itemCountModal.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  // 초기화 버튼
  const resetBtn = document.getElementById('mobile-reset-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (state.rightItems.length === 0) return;
      openConfirm({
        title: '챙길 목록을 비울까요?',
        message: '오른쪽 챙길 목록에 담긴 항목을 모두 비웁니다.',
        okLabel: '초기화',
        onConfirm: () => {
          const nowMs = Date.now();
          state.rightItems.forEach((it) => recordTombstone(`right:${it.id}`));
          state.rightItems = [];
          state.rightItemsClearedAt = nowMs;
          state.rightItemsOrderUpdatedAt = nowMs;
          lastAddedRightItemId = null;
          saveState();
          renderCatalog();
          renderRight(null);
        }
      });
    });
  }

  // 항목 추가 모달
  const itemModal = document.getElementById('item-modal');
  const addItemBtn = document.getElementById('mobile-add-item-btn');
  const closeItemModalBtn = document.getElementById('close-item-modal');
  const itemForm = document.getElementById('item-form');

  if (addItemBtn) {
    addItemBtn.addEventListener('click', () => {
      if (currentPage !== 'home') showPage('home', true);
      setModalVisible(itemModal, true);
      const nameInput = document.getElementById('item-name-input');
      if (nameInput) nameInput.focus();
    });
  }
  if (closeItemModalBtn) {
    closeItemModalBtn.addEventListener('click', () => setModalVisible(itemModal, false));
  }
  if (itemForm) {
    itemForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = document.getElementById('item-name-input');
      if (!nameInput) return;
      const itemsToAdd = Array.from(
        new Set(
          nameInput.value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
      if (itemsToAdd.length === 0) return;

      const scopeEl = document.querySelector('input[name="item-add-scope"]:checked');
      const scope = scopeEl ? scopeEl.value : 'once';
      const nowBase = Date.now();
      let addedCount = 0;

      if (scope === 'once') {
        let lastId = null;
        itemsToAdd.forEach((text, idx) => {
          const newId = `once-${nowBase}-${idx}`;
          state.rightItems.push({ id: newId, text, checked: false, updatedAt: nowBase });
          lastId = newId;
          addedCount += 1;
        });
        if (addedCount > 0) state.rightItemsOrderUpdatedAt = nowBase;
        if (lastId) lastAddedRightItemId = lastId;
        saveState();
        renderRight(lastId);
      } else {
        const cat = state.categories.find((c) => c.id === state.activeCategoryId);
        if (cat) {
          itemsToAdd.forEach((text, idx) => {
            if (!cat.items.some((existing) => existing.text === text)) {
              cat.items.push({ id: `c-${nowBase}-${idx}`, text, updatedAt: nowBase });
              addedCount += 1;
            }
          });
          if (addedCount > 0) cat.itemsOrderUpdatedAt = nowBase;
          saveState();
          renderCatalog();
        }
      }

      if (addedCount > 1) {
        showToast(`${addedCount}개 항목이 추가되었습니다.`);
      } else if (addedCount === 0 && scope === 'permanent') {
        showToast('이미 등록된 항목입니다.');
      }
      itemForm.reset();
      setModalVisible(itemModal, false);
    });
  }

  // 내비게이션 연결 (모바일 하단 + 데스크톱 상단 + 뒤로가기)
  if (navSettingsBtn) {
    navSettingsBtn.addEventListener('click', () => {
      showPage(currentPage === 'settings' ? 'home' : 'settings', true);
    });
  }
  if (navManualBtn) {
    navManualBtn.addEventListener('click', () => {
      showPage(currentPage === 'manual' ? 'home' : 'manual', true);
    });
  }
  if (navCalendarBtn) {
    navCalendarBtn.addEventListener('click', () => {
      showPage(currentPage === 'calendar' ? 'home' : 'calendar', true);
    });
  }
  if (navHomeBtn) {
    navHomeBtn.addEventListener('click', () => showPage('home', true));
  }

  document.querySelectorAll('.desktop-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-nav-target');
      if (target) showPage(target, true);
    });
  });

  ['settings-back-btn', 'manual-back-btn', 'calendar-back-btn'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => showPage('home', true));
  });

  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#/manual') {
      showPage('manual', false);
    } else if (window.location.hash === '#/settings') {
      showPage('settings', false);
    } else if (window.location.hash === '#/calendar') {
      showPage('calendar', false);
    } else {
      showPage('home', false);
    }
  });

  renderHome();
  document.body.classList.add('is-home-page');
  if (window.location.hash === '#/manual') {
    showPage('manual', false);
  } else if (window.location.hash === '#/settings') {
    showPage('settings', false);
  } else if (window.location.hash === '#/calendar') {
    showPage('calendar', false);
  }

  initInAppEscape({ showToast });
  initPwaGuide({ showToast, setModalVisible });
  initAppUpdater();

  function updateHomeSyncButton() {
    if (homeSyncBtn) {
      homeSyncBtn.hidden = !isSignedIn();
    }
  }

  setSyncUiRefreshListener(() => {
    updateHomeSyncButton();
    if (currentPage === 'settings') settingsCtrl.renderSettingsPage();
  });

  async function runCloudSync(force = false, showSyncedToast = false) {
    if (!isSignedIn()) {
      updateHomeSyncButton();
      return { ok: false, reason: 'not_signed_in' };
    }
    const res = await syncChecklistWithCloud({
      getLocalSnapshot: getCloudSnapshot,
      applyMergedState: applyMergedCloudState,
      force,
      onStatusChange: (label) => {
        state.googleAuth.lastSync = formatSyncTime(label);
        saveState({ skipCloud: true });
      }
    });
    if (res && res.ok && !res.skipped) {
      renderHome();
      calendarCtrl.renderCalendar();
      if (currentPage === 'settings') settingsCtrl.renderSettingsPage();
      if (showSyncedToast && state.googleAuth.email) {
        showToast(`${state.googleAuth.email} 계정과 동기화되었습니다.`);
      }
    }
    updateHomeSyncButton();
    return res;
  }

  if (homeSyncBtn) {
    homeSyncBtn.addEventListener('click', async () => {
      if (!isSignedIn()) {
        updateHomeSyncButton();
        return;
      }
      homeSyncBtn.disabled = true;
      if (homeSyncIcon) homeSyncIcon.classList.add('animate-spin');
      try {
        const res = await runCloudSync(true, false);
        if (res && res.ok) {
          showToast('클라우드 동기화가 완료되었습니다.');
        } else if (res && res.reason === 'busy') {
          showToast('이미 동기화 중입니다.');
        } else {
          showToast('동기화에 실패했습니다. 잠시 후 다시 시도해 주세요.');
        }
      } finally {
        homeSyncBtn.disabled = false;
        if (homeSyncIcon) homeSyncIcon.classList.remove('animate-spin');
        updateHomeSyncButton();
      }
    });
  }

  updateHomeSyncButton();
  const justSignedIn = consumeJustSignedInFlag();
  if (isSignedIn()) {
    runCloudSync(justSignedIn, justSignedIn);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isSignedIn() && shouldRunVisibilitySync()) {
      runCloudSync(false, false);
    }
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && isSignedIn() && shouldRunVisibilitySync()) {
      runCloudSync(false, false);
    }
  });
})();
