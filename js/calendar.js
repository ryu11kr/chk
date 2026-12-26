/**
 * 체크첩 — 달력, 날짜별 히스토리 저장 모달, 저장된 목록 상세/수정 모듈
 */

import { state, saveState, recordTombstone } from './storage.js';

export function createCalendarController({
  showPage,
  showToast,
  openConfirm,
  setModalVisible,
  renderHome
}) {
  const today = new Date();
  let calYear = today.getFullYear();
  let calMonth = today.getMonth();
  let calSelectedKey = `${calYear}-${calMonth + 1}-${today.getDate()}`;

  let saveCalYear = calYear;
  let saveCalMonth = calMonth;
  let saveCalSelectedKey = calSelectedKey;

  let activeHistoryRef = null;
  let editingHistoryRef = null;
  let stashedDraftRightItems = null;

  const saveHistoryModal = document.getElementById('save-history-modal');
  const saveHistoryInput = document.getElementById('save-history-title-input');
  const saveHistoryMeta = document.getElementById('save-history-meta');
  const saveHistoryEmptyMsg = document.getElementById('save-history-empty-msg');
  const saveHistorySubmitBtn = document.getElementById('save-history-submit-btn');
  const historyEditBanner = document.getElementById('history-edit-banner');
  const historyEditBannerLabel = document.getElementById('history-edit-banner-label');

  function renderSaveCalendar() {
    const monthLabel = document.getElementById('save-cal-month-label');
    const selectedBadge = document.getElementById('save-cal-selected-badge');
    const grid = document.getElementById('save-cal-grid');
    if (!monthLabel || !selectedBadge || !grid) return;

    monthLabel.textContent = `${saveCalYear}년 ${saveCalMonth + 1}월`;
    const [sy, sm, sd] = saveCalSelectedKey.split('-');
    selectedBadge.textContent = `${sy}.${sm}.${sd}`;
    grid.innerHTML = '';

    const firstDay = new Date(saveCalYear, saveCalMonth, 1).getDay();
    const daysInMonth = new Date(saveCalYear, saveCalMonth + 1, 0).getDate();
    const now = new Date();

    for (let i = 0; i < firstDay; i += 1) {
      grid.appendChild(document.createElement('div'));
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${saveCalYear}-${saveCalMonth + 1}-${day}`;
      const isSelected = key === saveCalSelectedKey;
      const isToday =
        saveCalYear === now.getFullYear() &&
        saveCalMonth === now.getMonth() &&
        day === now.getDate();

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(day);
      btn.className = isSelected
        ? 'h-8 rounded bg-light-primary text-light-on-primary font-mono text-label-sm tabular-nums'
        : isToday
          ? 'h-8 rounded border-[1.5px] border-light-primary bg-light-surface-container-lowest text-light-primary font-mono text-label-sm tabular-nums'
          : 'h-8 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary font-mono text-label-sm tabular-nums';

      btn.addEventListener('click', () => {
        saveCalSelectedKey = key;
        renderSaveCalendar();
      });
      grid.appendChild(btn);
    }
  }

  function renderCalendar() {
    const monthLabel = document.getElementById('cal-month-label');
    const grid = document.getElementById('cal-grid');
    const selectedLabel = document.getElementById('cal-selected-label');
    const selectedCount = document.getElementById('cal-selected-count');
    const listEl = document.getElementById('cal-history-list');
    if (!monthLabel || !grid || !selectedLabel || !selectedCount || !listEl) return;

    monthLabel.textContent = `${calYear}년 ${calMonth + 1}월`;
    grid.innerHTML = '';

    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const now = new Date();

    for (let i = 0; i < firstDay; i += 1) {
      grid.appendChild(document.createElement('div'));
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${calYear}-${calMonth + 1}-${day}`;
      const isSelected = key === calSelectedKey;
      const isToday =
        calYear === now.getFullYear() &&
        calMonth === now.getMonth() &&
        day === now.getDate();
      const hasHistory = Array.isArray(state.historyByDate[key]) && state.historyByDate[key].length > 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isSelected
        ? 'relative h-9 rounded bg-light-primary text-light-on-primary font-mono text-label-md tabular-nums flex items-center justify-center'
        : isToday
          ? 'relative h-9 rounded border-[1.5px] border-light-primary bg-light-surface-container-low text-light-primary font-mono text-label-md tabular-nums flex items-center justify-center'
          : 'relative h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary font-mono text-label-md tabular-nums flex items-center justify-center';

      const num = document.createElement('span');
      num.textContent = String(day);
      btn.appendChild(num);

      if (hasHistory) {
        const dot = document.createElement('span');
        dot.className = isSelected
          ? 'absolute bottom-1 w-1 h-1 rounded-full bg-light-on-primary'
          : 'absolute bottom-1 w-1 h-1 rounded-full bg-light-primary';
        btn.appendChild(dot);
      }

      btn.addEventListener('click', () => {
        calSelectedKey = key;
        renderCalendar();
      });
      grid.appendChild(btn);
    }

    const [y, m, d] = calSelectedKey.split('-');
    selectedLabel.textContent = `${y}년 ${m}월 ${d}일`;
    const entries = state.historyByDate[calSelectedKey] || [];
    selectedCount.textContent = `${entries.length}건`;

    listEl.innerHTML = '';
    if (entries.length === 0) {
      const emptyP = document.createElement('p');
      emptyP.setAttribute('data-design-text-token', 'body-md');
      emptyP.className = 'font-body text-body-md text-light-on-surface-variant py-1';
      emptyP.textContent = '이 날짜에 저장된 체크리스트가 없습니다.';
      listEl.appendChild(emptyP);
      return;
    }

    entries.forEach((entry) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className =
        'w-full text-left px-3 py-2.5 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary flex items-center justify-between gap-2 transition-colors';

      const left = document.createElement('div');
      left.className = 'flex flex-col gap-0.5 min-w-0';

      const titleSpan = document.createElement('span');
      titleSpan.setAttribute('data-design-text-token', 'body-md');
      titleSpan.className = 'font-body text-body-md text-light-on-surface font-medium truncate';
      titleSpan.textContent = entry.title;

      const metaSpan = document.createElement('span');
      metaSpan.setAttribute('data-design-text-token', 'label-sm');
      metaSpan.className = 'font-mono text-label-sm text-light-on-surface-variant tabular-nums';
      metaSpan.textContent = `${entry.items.length}개 항목 · ${entry.savedAt}`;

      left.appendChild(titleSpan);
      left.appendChild(metaSpan);

      const arrow = document.createElement('span');
      arrow.className = 'material-symbols-outlined text-[18px] text-light-on-surface-variant shrink-0';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = 'chevron_right';

      card.appendChild(left);
      card.appendChild(arrow);
      card.addEventListener('click', () => openHistoryDetail(calSelectedKey, entry.id));
      listEl.appendChild(card);
    });
  }

  function openHistoryDetail(dateKey, entryId) {
    const list = state.historyByDate[dateKey] || [];
    const entry = list.find((h) => h.id === entryId);
    if (!entry) return;

    activeHistoryRef = { dateKey, entryId };
    const [y, m, d] = dateKey.split('-');
    const titleEl = document.getElementById('history-detail-title');
    const metaEl = document.getElementById('history-detail-meta');
    const countEl = document.getElementById('history-detail-count');
    const container = document.getElementById('history-detail-items');
    if (!titleEl || !metaEl || !countEl || !container) return;

    titleEl.textContent = entry.title;
    metaEl.textContent = `${y}년 ${m}월 ${d}일 · ${entry.savedAt} 저장`;
    const doneCount = entry.items.filter((it) => it.checked).length;
    countEl.textContent = `${doneCount}/${entry.items.length}개`;

    container.innerHTML = '';
    entry.items.forEach((it) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.setAttribute('aria-pressed', it.checked ? 'true' : 'false');
      row.className = it.checked
        ? 'w-full text-left px-3 py-2.5 rounded border-[1.5px] border-light-primary bg-light-surface-variant flex items-center justify-between gap-2 cursor-pointer transition-colors'
        : 'w-full text-left px-3 py-2.5 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary flex items-center justify-between gap-2 cursor-pointer transition-colors';

      const txt = document.createElement('span');
      txt.setAttribute('data-design-text-token', 'body-md');
      txt.className = it.checked
        ? 'font-body text-body-md text-light-primary font-medium line-through'
        : 'font-body text-body-md text-light-on-surface';
      txt.textContent = Number(it.count) > 0 ? `${it.text} (${it.count}개)` : it.text;
      row.appendChild(txt);

      if (it.checked) {
        const tag = document.createElement('span');
        tag.setAttribute('data-design-text-token', 'label-sm');
        tag.className = 'font-label text-label-sm text-light-primary shrink-0';
        tag.textContent = '챙김';
        row.appendChild(tag);
      }

      row.addEventListener('click', () => {
        it.checked = !it.checked;
        saveState();
        openHistoryDetail(dateKey, entryId);
      });

      container.appendChild(row);
    });

    showPage('history', false);
  }

  function exitHistoryEditMode() {
    if (stashedDraftRightItems !== null) {
      state.rightItems = stashedDraftRightItems;
      stashedDraftRightItems = null;
    }
    editingHistoryRef = null;
    if (historyEditBanner) historyEditBanner.hidden = true;
    renderHome();
  }

  function bindEvents() {
    const calPrevBtn = document.getElementById('cal-prev-btn');
    const calNextBtn = document.getElementById('cal-next-btn');
    const saveCalPrevBtn = document.getElementById('save-cal-prev-btn');
    const saveCalNextBtn = document.getElementById('save-cal-next-btn');
    const closeSaveModalBtn = document.getElementById('close-save-history-modal');
    const saveForm = document.getElementById('save-history-form');
    const saveBtn = document.getElementById('mobile-save-btn');
    const historyBackBtn = document.getElementById('history-back-btn');
    const historyEditBtn = document.getElementById('history-edit-btn');
    const historyDeleteBtn = document.getElementById('history-delete-btn');
    const historyEditCancelBtn = document.getElementById('history-edit-cancel-btn');

    if (calPrevBtn) {
      calPrevBtn.addEventListener('click', () => {
        calMonth -= 1;
        if (calMonth < 0) {
          calMonth = 11;
          calYear -= 1;
        }
        renderCalendar();
      });
    }

    if (calNextBtn) {
      calNextBtn.addEventListener('click', () => {
        calMonth += 1;
        if (calMonth > 11) {
          calMonth = 0;
          calYear += 1;
        }
        renderCalendar();
      });
    }

    if (saveCalPrevBtn) {
      saveCalPrevBtn.addEventListener('click', () => {
        saveCalMonth -= 1;
        if (saveCalMonth < 0) {
          saveCalMonth = 11;
          saveCalYear -= 1;
        }
        renderSaveCalendar();
      });
    }

    if (saveCalNextBtn) {
      saveCalNextBtn.addEventListener('click', () => {
        saveCalMonth += 1;
        if (saveCalMonth > 11) {
          saveCalMonth = 0;
          saveCalYear += 1;
        }
        renderSaveCalendar();
      });
    }

    if (historyEditCancelBtn) {
      historyEditCancelBtn.addEventListener('click', () => {
        const ref = editingHistoryRef;
        exitHistoryEditMode();
        if (ref) openHistoryDetail(ref.dateKey, ref.entryId);
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        if (editingHistoryRef) {
          const { dateKey, entryId } = editingHistoryRef;
          const list = state.historyByDate[dateKey] || [];
          const entry = list.find((h) => h.id === entryId);
          if (entry) {
            entry.items = state.rightItems.map((i) => ({ text: i.text, checked: !!i.checked, ...(Number(i.count) > 0 ? { count: Number(i.count) } : {}) }));
            entry.updatedAt = Date.now();
          }
          exitHistoryEditMode();
          saveState();
          openHistoryDetail(dateKey, entryId);
          showToast('수정 내용이 저장되었습니다.');
          return;
        }

        const now = new Date();
        saveCalYear = now.getFullYear();
        saveCalMonth = now.getMonth();
        saveCalSelectedKey = `${saveCalYear}-${saveCalMonth + 1}-${now.getDate()}`;
        renderSaveCalendar();

        const isEmpty = state.rightItems.length === 0;
        if (saveHistoryMeta) {
          saveHistoryMeta.textContent = `현재 챙길 목록 ${state.rightItems.length}개 항목을 선택한 날짜에 저장합니다.`;
        }
        if (saveHistoryEmptyMsg) saveHistoryEmptyMsg.hidden = !isEmpty;
        if (saveHistorySubmitBtn) {
          saveHistorySubmitBtn.disabled = isEmpty;
          saveHistorySubmitBtn.classList.toggle('opacity-50', isEmpty);
        }
        if (saveHistoryInput) saveHistoryInput.value = '';
        setModalVisible(saveHistoryModal, true);
        if (!isEmpty && saveHistoryInput) saveHistoryInput.focus();
      });
    }

    if (closeSaveModalBtn) {
      closeSaveModalBtn.addEventListener('click', () => setModalVisible(saveHistoryModal, false));
    }

    if (saveForm) {
      saveForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!saveHistoryInput) return;
        const title = saveHistoryInput.value.trim();
        if (!title || !saveCalSelectedKey || state.rightItems.length === 0) return;

        const [yNum, mNum, dNum] = saveCalSelectedKey.split('-').map(Number);
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');

        if (!Array.isArray(state.historyByDate[saveCalSelectedKey])) {
          state.historyByDate[saveCalSelectedKey] = [];
        }
        const nowMs = Date.now();
        state.historyByDate[saveCalSelectedKey].unshift({
          id: `hist-${nowMs}`,
          title,
          savedAt: `${hh}:${mm}`,
          createdAt: nowMs,
          updatedAt: nowMs,
          items: state.rightItems.map((i) => ({ text: i.text, checked: !!i.checked, ...(Number(i.count) > 0 ? { count: Number(i.count) } : {}) }))
        });

        calYear = yNum;
        calMonth = mNum - 1;
        calSelectedKey = saveCalSelectedKey;
        saveState();
        setModalVisible(saveHistoryModal, false);
        showToast(`${mNum}월 ${dNum}일 달력에 저장되었습니다.`);
      });
    }

    if (historyBackBtn) {
      historyBackBtn.addEventListener('click', () => showPage('calendar', true));
    }

    if (historyEditBtn) {
      historyEditBtn.addEventListener('click', () => {
        if (!activeHistoryRef) return;
        const { dateKey, entryId } = activeHistoryRef;
        const list = state.historyByDate[dateKey] || [];
        const entry = list.find((h) => h.id === entryId);
        if (!entry) return;

        if (stashedDraftRightItems === null) {
          stashedDraftRightItems = state.rightItems.slice();
        }
        editingHistoryRef = { dateKey, entryId };

        const allCatalogItems = state.categories.flatMap((c) => c.items);
        state.rightItems = entry.items.map((it, idx) => {
          const match = allCatalogItems.find((ci) => ci.text === it.text);
          return {
            id: match ? match.id : `hist-item-${idx}-${Date.now()}`,
            text: it.text,
            checked: !!it.checked,
            ...(Number(it.count) > 0 ? { count: Number(it.count) } : {})
          };
        });

        if (historyEditBannerLabel) {
          historyEditBannerLabel.textContent = `수정 중: ${entry.title}`;
        }
        if (historyEditBanner) historyEditBanner.hidden = false;
        renderHome();
        showPage('home', true);
      });
    }

    if (historyDeleteBtn) {
      historyDeleteBtn.addEventListener('click', () => {
        if (!activeHistoryRef) return;
        const { dateKey, entryId } = activeHistoryRef;
        const list = state.historyByDate[dateKey] || [];
        const entry = list.find((h) => h.id === entryId);
        if (!entry) return;

        openConfirm({
          title: '저장된 목록을 삭제할까요?',
          message: `"${entry.title}" 기록을 달력에서 삭제합니다.`,
          okLabel: '삭제',
          onConfirm: () => {
            recordTombstone(`hist:${dateKey}:${entryId}`);
            state.historyByDate[dateKey] = list.filter((h) => h.id !== entryId);
            if (state.historyByDate[dateKey].length === 0) {
              delete state.historyByDate[dateKey];
            }
            activeHistoryRef = null;
            saveState();
            showPage('calendar', true);
          }
        });
      });
    }
  }

  return {
    bindEvents,
    renderCalendar
  };
}
