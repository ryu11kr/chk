/**
 * 체크첩 — 설정 페이지 (Google 로그인·동기화, 카테고리·항목 관리, 기기 데이터 초기화)
 */

import {
  state,
  saveState,
  resetAllDeviceData,
  createDefaultCategories,
  recordTombstone,
  getCloudSnapshot,
  applyMergedCloudState,
  formatSyncTime,
  syncAuthStateFromSession
} from './storage.js';
import {
  startGoogleLogin,
  signOutGoogle,
  syncChecklistWithCloud,
  deleteAllChecklistCloudData
} from './cloud-sync.js';
import { enableLongPressReorder } from './drag-reorder.js';

export function createSettingsController({
  openConfirm,
  setModalVisible,
  showToast,
  renderHome,
  renderCalendar
}) {
  const settingsCatList = document.getElementById('settings-cat-list');
  const settingsCatTabs = document.getElementById('settings-cat-tabs');
  const settingsItemList = document.getElementById('settings-item-list');
  let editingCategoryId = null;
  let editingItemId = null;
  let isItemSelectMode = false;
  let selectedItemIds = new Set();

  function updateItemSelectionBars(selectedCat) {
    const toolbar = document.getElementById('settings-item-toolbar');
    const bulkBar = document.getElementById('settings-item-bulk-bar');
    const selectAllBtn = document.getElementById('settings-item-select-all-btn');
    const bulkDeleteBtn = document.getElementById('settings-item-bulk-delete-btn');
    const items = selectedCat && Array.isArray(selectedCat.items) ? selectedCat.items : [];
    const hasItems = items.length > 0;

    if (!hasItems) {
      isItemSelectMode = false;
      selectedItemIds.clear();
    } else {
      const validIds = new Set(items.map((i) => i.id));
      Array.from(selectedItemIds).forEach((id) => {
        if (!validIds.has(id)) selectedItemIds.delete(id);
      });
    }

    if (toolbar) toolbar.hidden = !hasItems || isItemSelectMode;
    if (bulkBar) bulkBar.hidden = !hasItems || !isItemSelectMode;

    if (selectAllBtn && hasItems) {
      const allSelected = selectedItemIds.size === items.length;
      selectAllBtn.textContent = allSelected ? '전체 해제' : '전체 선택';
    }

    if (bulkDeleteBtn) {
      const count = selectedItemIds.size;
      bulkDeleteBtn.textContent = `${count}개 삭제`;
      bulkDeleteBtn.disabled = count === 0;
      bulkDeleteBtn.className =
        count > 0
          ? 'px-3 py-1 rounded bg-light-error text-light-on-error font-label text-label-sm hover:opacity-90 transition-opacity'
          : 'px-3 py-1 rounded bg-light-error text-light-on-error font-label text-label-sm opacity-40 cursor-not-allowed transition-opacity';
    }
  }

  function renderSettingsGoogle() {
    const badge = document.getElementById('google-sync-badge');
    const loginBox = document.getElementById('google-login-box');
    const syncBox = document.getElementById('google-sync-box');
    const emailEl = document.getElementById('google-account-email');
    const lastSyncEl = document.getElementById('google-last-sync');
    const autoSyncEl = document.getElementById('google-auto-sync');
    const catCountEl = document.getElementById('sync-count-categories');
    const histCountEl = document.getElementById('sync-count-history');
    const rightCountEl = document.getElementById('sync-count-right');
    if (!badge || !loginBox || !syncBox) return;

    if (state.googleAuth.signedIn) {
      badge.textContent = '동기화됨';
      badge.className =
        'px-2 py-0.5 rounded-full border border-light-primary bg-light-surface-variant text-light-primary font-label text-label-sm';
      loginBox.hidden = true;
      syncBox.hidden = false;
      if (emailEl) emailEl.textContent = state.googleAuth.email;
      if (lastSyncEl) lastSyncEl.textContent = state.googleAuth.lastSync || '방금 동기화됨';
      if (autoSyncEl) autoSyncEl.checked = !!state.googleAuth.autoSync;

      const totalItems = state.categories.reduce(
        (sum, c) => sum + (Array.isArray(c.items) ? c.items.length : 0),
        0
      );
      const totalHistory = Object.keys(state.historyByDate).reduce(
        (sum, k) => sum + (Array.isArray(state.historyByDate[k]) ? state.historyByDate[k].length : 0),
        0
      );
      if (catCountEl) catCountEl.textContent = `${state.categories.length} / ${totalItems}`;
      if (histCountEl) histCountEl.textContent = `${totalHistory}건`;
      if (rightCountEl) rightCountEl.textContent = `${state.rightItems.length}개`;
    } else {
      badge.textContent = '미연결';
      badge.className =
        'px-2 py-0.5 rounded-full border border-light-outline-variant bg-light-surface-container text-light-on-surface-variant font-label text-label-sm';
      loginBox.hidden = false;
      syncBox.hidden = true;
    }
  }

  function renderSettingsCategories() {
    if (!settingsCatList) return;
    settingsCatList.innerHTML = '';

    const canReorder = state.categories.length > 1;

    state.categories.forEach((cat) => {
      const isEditing = editingCategoryId === cat.id;
      const row = document.createElement('div');
      row.setAttribute('data-item-id', cat.id);
      row.className =
        'reorder-item flex items-center justify-between gap-2 px-3 py-2 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-low';

      const info = document.createElement('div');
      info.className = 'flex items-center gap-2 min-w-0 flex-1';

      const handle = document.createElement('span');
      handle.setAttribute('data-drag-handle', 'true');
      handle.setAttribute('aria-hidden', 'true');
      handle.className = canReorder && !isEditing
        ? 'material-symbols-outlined text-[18px] text-light-on-surface-variant shrink-0 cursor-grab active:cursor-grabbing'
        : 'material-symbols-outlined text-[18px] text-light-outline opacity-40 shrink-0 cursor-default';
      handle.textContent = 'drag_indicator';
      info.appendChild(handle);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1 shrink-0';

      if (isEditing) {
        const input = document.createElement('input');
        input.type = 'text';
        input.value = cat.name;
        input.setAttribute('data-no-drag', 'true');
        input.setAttribute('aria-label', `${cat.name} 새 카테고리 이름`);
        input.className =
          'flex-1 min-w-0 px-2.5 py-1 rounded border-[1.5px] border-light-primary bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-0';

        const commitEdit = () => {
          const nextName = input.value.trim();
          if (!nextName) {
            showToast('카테고리 이름을 입력해주세요.');
            input.focus();
            return;
          }
          editingCategoryId = null;
          if (nextName === cat.name) {
            renderSettingsCategories();
            return;
          }
          cat.name = nextName;
          cat.updatedAt = Date.now();
          saveState();
          renderHome();
          renderSettingsPage();
          showToast('카테고리 이름이 수정되었습니다.');
        };

        const cancelEdit = () => {
          editingCategoryId = null;
          renderSettingsCategories();
        };

        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitEdit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelEdit();
          }
        });

        info.appendChild(input);

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.setAttribute('data-no-drag', 'true');
        saveBtn.setAttribute('aria-label', `${cat.name} 카테고리 이름 저장`);
        saveBtn.className =
          'px-2.5 h-7 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm transition-colors shrink-0';
        saveBtn.textContent = '저장';
        saveBtn.addEventListener('click', commitEdit);

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.setAttribute('data-no-drag', 'true');
        cancelBtn.setAttribute('aria-label', '카테고리 이름 수정 취소');
        cancelBtn.className =
          'w-7 h-7 rounded flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container transition-colors shrink-0';
        cancelBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>';
        cancelBtn.addEventListener('click', cancelEdit);

        actions.appendChild(saveBtn);
        actions.appendChild(cancelBtn);
      } else {
        const nameSpan = document.createElement('span');
        nameSpan.className = 'font-body text-body-md text-light-on-surface truncate';
        nameSpan.textContent = cat.name;

        const countSpan = document.createElement('span');
        countSpan.className = 'font-mono text-label-sm text-light-on-surface-variant tabular-nums shrink-0';
        countSpan.textContent = `${cat.items.length}개`;

        info.appendChild(nameSpan);
        info.appendChild(countSpan);

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.setAttribute('data-no-drag', 'true');
        editBtn.setAttribute('aria-label', `${cat.name} 카테고리 수정`);
        editBtn.className =
          'w-7 h-7 rounded flex items-center justify-center text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container transition-colors shrink-0';
        editBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span>';
        editBtn.addEventListener('click', () => {
          editingCategoryId = cat.id;
          renderSettingsCategories();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.setAttribute('data-no-drag', 'true');
        delBtn.setAttribute('aria-label', `${cat.name} 카테고리 삭제`);
        delBtn.disabled = !canReorder;
        delBtn.className =
          !canReorder
            ? 'w-7 h-7 rounded flex items-center justify-center text-light-outline opacity-40 cursor-not-allowed shrink-0'
            : 'w-7 h-7 rounded flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-light-surface-container transition-colors shrink-0';
        delBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>';
        delBtn.addEventListener('click', () => {
          if (state.categories.length <= 1) return;
          openConfirm({
            title: '카테고리를 삭제할까요?',
            message: `"${cat.name}" 카테고리와 포함된 항목(${cat.items.length}개)이 모두 삭제됩니다.`,
            okLabel: '삭제',
            onConfirm: () => {
              const removedIds = new Set(cat.items.map((i) => i.id));
              recordTombstone(`cat:${cat.id}`);
              removedIds.forEach((rid) => {
                recordTombstone(`right:${rid}`);
              });
              state.categories = state.categories.filter((c) => c.id !== cat.id);
              state.rightItems = state.rightItems.filter((i) => !removedIds.has(i.id));
              if (state.activeCategoryId === cat.id) state.activeCategoryId = state.categories[0].id;
              if (state.settingsCategoryId === cat.id) state.settingsCategoryId = state.categories[0].id;
              saveState();
              renderHome();
              renderSettingsPage();
            }
          });
        });

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
      }

      row.appendChild(info);
      row.appendChild(actions);
      settingsCatList.appendChild(row);
    });
  }

  function renderSettingsItems() {
    if (!settingsCatTabs || !settingsItemList) return;
    if (!state.categories.some((c) => c.id === state.settingsCategoryId)) {
      state.settingsCategoryId = state.categories[0].id;
    }

    settingsCatTabs.innerHTML = '';
    state.categories.forEach((cat) => {
      const active = cat.id === state.settingsCategoryId;
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.setAttribute('data-cat-id', cat.id);
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.className = active
        ? 'px-3 py-1 rounded-full bg-light-primary text-light-on-primary border-[1.5px] border-light-primary font-label text-label-md shrink-0 transition-colors'
        : 'px-3 py-1 rounded-full bg-light-surface-container-lowest text-light-on-surface-variant border-[1.5px] border-light-outline-variant hover:border-light-primary font-label text-label-md shrink-0 transition-colors';
      tab.textContent = cat.name;
      tab.addEventListener('click', () => {
        state.settingsCategoryId = cat.id;
        editingItemId = null;
        isItemSelectMode = false;
        selectedItemIds.clear();
        renderSettingsItems();
      });
      settingsCatTabs.appendChild(tab);
    });

    const selectedCat = state.categories.find((c) => c.id === state.settingsCategoryId);
    updateItemSelectionBars(selectedCat);
    settingsItemList.innerHTML = '';
    if (!selectedCat || selectedCat.items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'font-label text-label-md text-light-on-surface-variant py-2 text-center';
      empty.textContent = '등록된 항목이 없습니다.';
      settingsItemList.appendChild(empty);
      return;
    }

    selectedCat.items.forEach((item) => {
      const isEditing = !isItemSelectMode && editingItemId === item.id;
      const isChecked = isItemSelectMode && selectedItemIds.has(item.id);
      const row = document.createElement('div');
      row.className = isChecked
        ? 'flex items-center justify-between gap-2 px-3 py-1.5 rounded border-[1.5px] border-light-primary bg-light-surface-variant cursor-pointer transition-colors'
        : isItemSelectMode
          ? 'flex items-center justify-between gap-2 px-3 py-1.5 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:border-light-primary transition-colors'
          : 'flex items-center justify-between gap-2 px-3 py-1.5 rounded border-[1.5px] border-light-outline-variant bg-light-surface-container-lowest';

      if (isItemSelectMode) {
        const label = document.createElement('label');
        label.className = 'flex items-center gap-2.5 flex-1 min-w-0 py-0.5 cursor-pointer';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = isChecked;
        checkbox.setAttribute('aria-label', `${item.text} 선택`);
        checkbox.className = 'w-4 h-4 accent-light-primary rounded shrink-0';
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) {
            selectedItemIds.add(item.id);
          } else {
            selectedItemIds.delete(item.id);
          }
          renderSettingsItems();
        });

        const textSpan = document.createElement('span');
        textSpan.className = 'font-body text-body-md text-light-on-surface truncate min-w-0';
        textSpan.textContent = item.text;

        label.appendChild(checkbox);
        label.appendChild(textSpan);
        row.appendChild(label);
        settingsItemList.appendChild(row);
        return;
      }

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1 shrink-0';

      if (isEditing) {
        const input = document.createElement('input');
        input.type = 'text';
        input.value = item.text;
        input.setAttribute('aria-label', `${item.text} 새 항목 이름`);
        input.className =
          'flex-1 min-w-0 px-2.5 py-1 rounded border-[1.5px] border-light-primary bg-light-surface-container-lowest font-body text-body-md text-light-on-surface focus:outline-none focus:ring-0';

        const commitEdit = () => {
          const nextText = input.value.trim();
          if (!nextText) {
            showToast('항목 이름을 입력해주세요.');
            input.focus();
            return;
          }
          if (nextText === item.text) {
            editingItemId = null;
            renderSettingsItems();
            return;
          }
          if (selectedCat.items.some((existing) => existing.id !== item.id && existing.text === nextText)) {
            showToast('이미 등록된 항목입니다.');
            input.focus();
            return;
          }
          editingItemId = null;
          const nowMs = Date.now();
          item.text = nextText;
          item.updatedAt = nowMs;
          state.rightItems.forEach((r) => {
            if (r.id === item.id) {
              r.text = nextText;
              r.updatedAt = nowMs;
            }
          });
          saveState();
          renderHome();
          renderSettingsPage();
          showToast('항목 이름이 수정되었습니다.');
        };

        const cancelEdit = () => {
          editingItemId = null;
          renderSettingsItems();
        };

        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitEdit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelEdit();
          }
        });

        row.appendChild(input);

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.setAttribute('aria-label', `${item.text} 항목 저장`);
        saveBtn.className =
          'px-2.5 h-7 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm transition-colors shrink-0';
        saveBtn.textContent = '저장';
        saveBtn.addEventListener('click', commitEdit);

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.setAttribute('aria-label', '항목 수정 취소');
        cancelBtn.className =
          'w-7 h-7 rounded flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container transition-colors shrink-0';
        cancelBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>';
        cancelBtn.addEventListener('click', cancelEdit);

        actions.appendChild(saveBtn);
        actions.appendChild(cancelBtn);
      } else {
        const textSpan = document.createElement('span');
        textSpan.className = 'font-body text-body-md text-light-on-surface truncate min-w-0';
        textSpan.textContent = item.text;

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.setAttribute('aria-label', `${item.text} 항목 수정`);
        editBtn.className =
          'w-7 h-7 rounded flex items-center justify-center text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container transition-colors shrink-0';
        editBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span>';
        editBtn.addEventListener('click', () => {
          editingItemId = item.id;
          renderSettingsItems();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.setAttribute('aria-label', `${item.text} 항목 삭제`);
        delBtn.className =
          'w-7 h-7 rounded flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-light-surface-container transition-colors shrink-0';
        delBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>';
        delBtn.addEventListener('click', () => {
          openConfirm({
            title: '항목을 삭제할까요?',
            message: `"${item.text}" 항목을 목록에서 완전히 삭제합니다.`,
            okLabel: '삭제',
            onConfirm: () => {
              recordTombstone(`item:${selectedCat.id}:${item.id}`);
              recordTombstone(`right:${item.id}`);
              selectedCat.items = selectedCat.items.filter((i) => i.id !== item.id);
              state.rightItems = state.rightItems.filter((i) => i.id !== item.id);
              if (editingItemId === item.id) editingItemId = null;
              saveState();
              renderHome();
              renderSettingsPage();
            }
          });
        });

        row.appendChild(textSpan);
        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
      }

      row.appendChild(actions);
      settingsItemList.appendChild(row);
    });
  }

  function renderSettingsPage() {
    renderSettingsGoogle();
    renderSettingsCategories();
    renderSettingsItems();
  }

  function bindEvents() {
    const googleLoginBtn = document.getElementById('google-login-btn');
    const googleLogoutBtn = document.getElementById('google-logout-btn');
    const googleWithdrawBtn = document.getElementById('google-withdraw-btn');
    const googleAutoSyncEl = document.getElementById('google-auto-sync');
    const googleSyncNowBtn = document.getElementById('google-sync-now-btn');
    const catForm = document.getElementById('settings-cat-form');
    const itemForm = document.getElementById('settings-item-form');
    const selectModeBtn = document.getElementById('settings-item-select-mode-btn');
    const selectAllBtn = document.getElementById('settings-item-select-all-btn');
    const bulkDeleteBtn = document.getElementById('settings-item-bulk-delete-btn');
    const bulkCancelBtn = document.getElementById('settings-item-bulk-cancel-btn');
    const deviceResetBtn = document.getElementById('device-reset-btn');

    if (googleLoginBtn) {
      googleLoginBtn.addEventListener('click', async () => {
        googleLoginBtn.disabled = true;
        const res = await startGoogleLogin();
        if (!res.ok) {
          googleLoginBtn.disabled = false;
          showToast(res.message || '로그인을 시작할 수 없습니다.');
        }
      });
    }

    if (googleLogoutBtn) {
      googleLogoutBtn.addEventListener('click', () => {
        signOutGoogle();
        syncAuthStateFromSession();
        saveState({ skipCloud: true });
        renderSettingsGoogle();
        showToast('로그아웃되었습니다.');
      });
    }

    if (googleWithdrawBtn) {
      googleWithdrawBtn.addEventListener('click', () => {
        openConfirm({
          title: '서비스에서 탈퇴할까요?',
          message: '탈퇴 시 서버에 저장된 동기화 데이터는 모두 삭제됩니다. 이 기기에 저장된 체크리스트·카테고리·달력 데이터는 삭제되지 않고 그대로 남습니다.',
          okLabel: '탈퇴하기',
          onConfirm: async () => {
            googleWithdrawBtn.disabled = true;
            const prevText = googleWithdrawBtn.textContent;
            googleWithdrawBtn.textContent = '처리 중...';
            const res = await deleteAllChecklistCloudData();
            googleWithdrawBtn.disabled = false;
            googleWithdrawBtn.textContent = prevText;

            if (res && res.ok) {
              signOutGoogle();
              syncAuthStateFromSession();
              state.googleAuth.lastSync = '';
              saveState({ skipCloud: true });
              renderSettingsGoogle();
              showToast('서비스 탈퇴가 완료되었습니다. 서버 데이터는 삭제되었으며 기기 데이터는 유지됩니다.');
            } else if (res && res.status === 401) {
              signOutGoogle();
              syncAuthStateFromSession();
              saveState({ skipCloud: true });
              renderSettingsGoogle();
              showToast('로그인 세션이 만료되었습니다. 다시 로그인한 뒤 탈퇴를 진행해 주세요.');
            } else {
              showToast('서버 데이터 삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.');
            }
          }
        });
      });
    }

    if (googleAutoSyncEl) {
      googleAutoSyncEl.addEventListener('change', (e) => {
        state.googleAuth.autoSync = e.target.checked;
        saveState();
      });
    }

    if (googleSyncNowBtn) {
      googleSyncNowBtn.addEventListener('click', async () => {
        const labelEl = document.getElementById('google-sync-now-label');
        if (labelEl) labelEl.textContent = '동기화 중...';
        googleSyncNowBtn.disabled = true;
        const res = await syncChecklistWithCloud({
          getLocalSnapshot: getCloudSnapshot,
          applyMergedState: applyMergedCloudState,
          force: true,
          onStatusChange: (label) => {
            state.googleAuth.lastSync = formatSyncTime(label);
            saveState({ skipCloud: true });
          }
        });
        googleSyncNowBtn.disabled = false;
        renderHome();
        renderCalendar();
        renderSettingsPage();
        if (res && res.ok) {
          if (labelEl) {
            labelEl.textContent = '동기화 완료';
            setTimeout(() => {
              labelEl.textContent = '지금 동기화';
            }, 1500);
          }
          showToast('클라우드 동기화가 완료되었습니다.');
        } else {
          if (labelEl) labelEl.textContent = '지금 동기화';
          showToast('동기화에 실패했습니다. 네트워크를 확인해 주세요.');
        }
      });
    }

    if (catForm) {
      catForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('settings-cat-input');
        if (!input) return;
        const namesToAdd = Array.from(
          new Set(
            input.value
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          )
        );
        if (namesToAdd.length === 0) return;

        const nowBase = Date.now();
        let addedCount = 0;
        let lastAddedId = null;

        namesToAdd.forEach((name, idx) => {
          if (!state.categories.some((existing) => existing.name === name)) {
            const id = `cat-${nowBase}-${idx}`;
            state.categories.push({
              id,
              name,
              items: [],
              updatedAt: nowBase,
              itemsOrderUpdatedAt: nowBase
            });
            addedCount += 1;
            lastAddedId = id;
          }
        });

        if (addedCount > 0 && lastAddedId) {
          state.categoriesOrderUpdatedAt = nowBase;
          state.activeCategoryId = lastAddedId;
          state.activeCategoryUpdatedAt = nowBase;
          state.settingsCategoryId = lastAddedId;
          saveState();
          renderHome();
          renderSettingsPage();
          if (addedCount > 1) {
            showToast(`${addedCount}개 카테고리가 추가되었습니다.`);
          }
        } else {
          showToast('이미 등록된 카테고리입니다.');
        }
        catForm.reset();
      });
    }

    if (itemForm) {
      itemForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('settings-item-input');
        if (!input) return;
        const itemsToAdd = Array.from(
          new Set(
            input.value
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          )
        );
        if (itemsToAdd.length === 0) return;

        const cat = state.categories.find((c) => c.id === state.settingsCategoryId);
        if (cat) {
          const nowBase = Date.now();
          let addedCount = 0;
          itemsToAdd.forEach((text, idx) => {
            if (!cat.items.some((existing) => existing.text === text)) {
              cat.items.push({ id: `c-${nowBase}-${idx}`, text, updatedAt: nowBase });
              addedCount += 1;
            }
          });
          if (addedCount > 0) cat.itemsOrderUpdatedAt = nowBase;
          saveState();
          renderHome();
          renderSettingsPage();
          if (addedCount > 1) {
            showToast(`${addedCount}개 항목이 추가되었습니다.`);
          } else if (addedCount === 0) {
            showToast('이미 등록된 항목입니다.');
          }
        }
        itemForm.reset();
      });
    }

    if (selectModeBtn) {
      selectModeBtn.addEventListener('click', () => {
        isItemSelectMode = true;
        editingItemId = null;
        selectedItemIds.clear();
        renderSettingsItems();
      });
    }

    if (bulkCancelBtn) {
      bulkCancelBtn.addEventListener('click', () => {
        isItemSelectMode = false;
        selectedItemIds.clear();
        renderSettingsItems();
      });
    }

    if (selectAllBtn) {
      selectAllBtn.addEventListener('click', () => {
        const selectedCat = state.categories.find((c) => c.id === state.settingsCategoryId);
        if (!selectedCat || selectedCat.items.length === 0) return;
        if (selectedItemIds.size === selectedCat.items.length) {
          selectedItemIds.clear();
        } else {
          selectedCat.items.forEach((it) => selectedItemIds.add(it.id));
        }
        renderSettingsItems();
      });
    }

    if (bulkDeleteBtn) {
      bulkDeleteBtn.addEventListener('click', () => {
        const selectedCat = state.categories.find((c) => c.id === state.settingsCategoryId);
        if (!selectedCat || selectedItemIds.size === 0) return;
        const count = selectedItemIds.size;
        openConfirm({
          title: `선택한 ${count}개 항목을 삭제할까요?`,
          message: `"${selectedCat.name}"에서 선택한 ${count}개 항목을 목록에서 완전히 삭제합니다.`,
          okLabel: '삭제',
          onConfirm: () => {
            const removeSet = new Set(selectedItemIds);
            removeSet.forEach((rid) => {
              recordTombstone(`item:${selectedCat.id}:${rid}`);
              recordTombstone(`right:${rid}`);
            });
            selectedCat.items = selectedCat.items.filter((i) => !removeSet.has(i.id));
            state.rightItems = state.rightItems.filter((i) => !removeSet.has(i.id));
            isItemSelectMode = false;
            selectedItemIds.clear();
            editingItemId = null;
            saveState();
            renderHome();
            renderSettingsPage();
            showToast(`${count}개 항목이 삭제되었습니다.`);
          }
        });
      });
    }

    if (deviceResetBtn) {
      deviceResetBtn.addEventListener('click', () => {
        openConfirm({
          title: '이 기기 데이터를 초기화할까요?',
          message: '저장된 챙길 목록, 커스텀 카테고리·항목, 달력 기록이 모두 초기 상태로 되돌아갑니다.',
          okLabel: '초기화',
          onConfirm: () => {
            resetAllDeviceData();
            renderHome();
            renderCalendar();
            renderSettingsPage();
            showToast('이 기기 데이터가 초기화되었습니다.');
          }
        });
      });
    }

    if (settingsCatList) {
      enableLongPressReorder({
        container: settingsCatList,
        itemSelector: '[data-item-id]',
        handleSelector: '[data-drag-handle]',
        holdMs: 280,
        onReorder: (orderedIds) => {
          const byId = new Map(state.categories.map((c) => [c.id, c]));
          const reordered = orderedIds.map((id) => byId.get(id)).filter(Boolean);
          const seen = new Set(reordered.map((c) => c.id));
          state.categories.forEach((c) => {
            if (!seen.has(c.id)) reordered.push(c);
          });
          state.categories = reordered;
          state.categoriesOrderUpdatedAt = Date.now();
          saveState();
          renderHome();
          renderSettingsPage();
          showToast('카테고리 순서가 저장되었습니다.');
        }
      });
    }

    const catActionModal = document.getElementById('cat-items-action-modal');
    const catActionTitleEl = document.getElementById('cat-action-modal-title');
    const closeCatActionModalBtn = document.getElementById('close-cat-action-modal');
    const catActionCancelBtn = document.getElementById('cat-action-cancel-btn');
    const catActionForm = document.getElementById('cat-action-form');
    const catActionResetRadio = document.getElementById('cat-action-reset-radio');
    const catActionClearRadio = document.getElementById('cat-action-clear-radio');
    const catActionResetDesc = document.getElementById('cat-action-reset-desc');
    let actionTargetCatId = null;

    function openCatActionModal(catId) {
      const cat = state.categories.find((c) => c.id === catId);
      if (!cat || !catActionModal) return;
      if (window.getSelection) {
        try {
          window.getSelection().removeAllRanges();
        } catch (_) {}
      }
      actionTargetCatId = cat.id;
      if (catActionTitleEl) catActionTitleEl.textContent = `${cat.name} 항목 관리`;

      const defaultCat = createDefaultCategories().find((d) => d.id === cat.id);
      if (catActionResetRadio && catActionClearRadio) {
        if (defaultCat) {
          catActionResetRadio.disabled = false;
          catActionResetRadio.checked = true;
          if (catActionResetDesc) {
            catActionResetDesc.textContent = `처음 설치 시 기본 항목(${defaultCat.items.length}개)만 남깁니다.`;
          }
        } else {
          catActionResetRadio.disabled = true;
          catActionClearRadio.checked = true;
          if (catActionResetDesc) {
            catActionResetDesc.textContent = '직접 추가한 카테고리는 기본 항목이 없습니다.';
          }
        }
      }

      if (typeof setModalVisible === 'function') {
        setModalVisible(catActionModal, true);
      } else {
        catActionModal.hidden = false;
      }
    }

    function closeCatActionModal() {
      actionTargetCatId = null;
      if (!catActionModal) return;
      if (typeof setModalVisible === 'function') {
        setModalVisible(catActionModal, false);
      } else {
        catActionModal.hidden = true;
      }
    }

    if (closeCatActionModalBtn) {
      closeCatActionModalBtn.addEventListener('click', closeCatActionModal);
    }
    if (catActionCancelBtn) {
      catActionCancelBtn.addEventListener('click', closeCatActionModal);
    }
    if (catActionForm) {
      catActionForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const cat = state.categories.find((c) => c.id === actionTargetCatId);
        if (!cat) {
          closeCatActionModal();
          return;
        }
        const selectedEl = catActionForm.querySelector('input[name="cat-items-action"]:checked');
        const action = selectedEl ? selectedEl.value : 'clear';
        const oldIds = new Set(cat.items.map((i) => i.id));

        const nowMs = Date.now();
        if (action === 'reset') {
          const defaultCat = createDefaultCategories().find((d) => d.id === cat.id);
          if (!defaultCat) return;
          cat.items = JSON.parse(JSON.stringify(defaultCat.items)).map((it) => ({ ...it, updatedAt: nowMs }));
          const keptIds = new Set(cat.items.map((i) => i.id));
          oldIds.forEach((oid) => {
            if (!keptIds.has(oid)) {
              recordTombstone(`item:${cat.id}:${oid}`);
              recordTombstone(`right:${oid}`);
            }
          });
          state.rightItems = state.rightItems.filter((i) => !oldIds.has(i.id) || keptIds.has(i.id));
          showToast(`"${cat.name}" 항목이 기본 항목으로 초기화되었습니다.`);
        } else {
          oldIds.forEach((oid) => {
            recordTombstone(`item:${cat.id}:${oid}`);
            recordTombstone(`right:${oid}`);
          });
          cat.items = [];
          state.rightItems = state.rightItems.filter((i) => !oldIds.has(i.id));
          showToast(`"${cat.name}" 항목이 전체 삭제되었습니다.`);
        }
        cat.itemsOrderUpdatedAt = nowMs;

        editingItemId = null;
        state.settingsCategoryId = cat.id;
        saveState();
        renderHome();
        renderSettingsPage();
        closeCatActionModal();
      });
    }

    if (settingsCatTabs) {
      let holdTimer = null;
      let activePointerId = null;
      let isHolding = false;
      let startX = 0;
      let startY = 0;
      let suppressClickUntil = 0;

      const clearHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        activePointerId = null;
        isHolding = false;
      };

      settingsCatTabs.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const tabEl = e.target.closest('[data-cat-id]');
        if (!tabEl || !settingsCatTabs.contains(tabEl)) return;
        const catId = tabEl.getAttribute('data-cat-id');
        if (!catId) return;

        clearHold();
        activePointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;

        holdTimer = setTimeout(() => {
          holdTimer = null;
          isHolding = true;
          suppressClickUntil = Date.now() + 600;
          if (navigator.vibrate) {
            try {
              navigator.vibrate(15);
            } catch (_) {}
          }
          openCatActionModal(catId);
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
          if (isHolding) {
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

      settingsCatTabs.addEventListener(
        'click',
        (e) => {
          if (Date.now() < suppressClickUntil) {
            e.preventDefault();
            e.stopPropagation();
          }
        },
        true
      );

      settingsCatTabs.addEventListener('selectstart', (e) => e.preventDefault());
      settingsCatTabs.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  return {
    bindEvents,
    renderSettingsPage
  };
}
