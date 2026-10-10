/**
 * NoteCraft - Dashboard Logic Controller
 * Full-screen library manager with statistics, grid/list view, modal editor, and backup tools.
 */

import {
  getNotes,
  saveNote,
  deleteNote,
  togglePin,
  getAllTags,
  getSettings,
  updateSettings,
  exportNotesAsJson,
  exportNotesAsMarkdown,
  importNotesFromJson
} from '../shared/storage.js';

import {
  formatTimeAgo,
  formatFullDate,
  getDomain,
  renderSafeMarkdown,
  getStats,
  escapeHtml
} from '../shared/utils.js';

const state = {
  notes: [],
  filteredNotes: [],
  activeFilter: 'all',
  searchQuery: '',
  sortBy: 'updated',
  layout: 'grid', // 'grid' | 'list'
  editingNoteId: null,
  modalColor: 'indigo',
  modalTags: new Set(),
  settings: { theme: 'dark' }
};

const elements = {
  btnNewNoteModal: document.getElementById('btnNewNoteModal'),
  sidebarNav: document.querySelector('.sidebar-nav'),
  sidebarTagsList: document.getElementById('sidebarTagsList'),
  badgeAllCount: document.getElementById('badgeAllCount'),
  badgePinnedCount: document.getElementById('badgePinnedCount'),
  badgeClipsCount: document.getElementById('badgeClipsCount'),

  btnExportMenu: document.getElementById('btnExportMenu'),
  importFileInput: document.getElementById('importFileInput'),
  btnToggleTheme: document.getElementById('btnToggleTheme'),

  dashSearchInput: document.getElementById('dashSearchInput'),
  btnDashClearSearch: document.getElementById('btnDashClearSearch'),
  sortSelect: document.getElementById('sortSelect'),
  btnLayoutGrid: document.getElementById('btnLayoutGrid'),
  btnLayoutList: document.getElementById('btnLayoutList'),

  statTotalNotes: document.getElementById('statTotalNotes'),
  statPinnedNotes: document.getElementById('statPinnedNotes'),
  statWebClips: document.getElementById('statWebClips'),
  statTotalWords: document.getElementById('statTotalWords'),

  currentViewTitle: document.getElementById('currentViewTitle'),
  currentViewSub: document.getElementById('currentViewSub'),
  dashboardNotesContainer: document.getElementById('dashboardNotesContainer'),
  dashEmptyState: document.getElementById('dashEmptyState'),

  // Note Modal
  noteModal: document.getElementById('noteModal'),
  modalHeaderTitle: document.getElementById('modalHeaderTitle'),
  btnModalClose: document.getElementById('btnModalClose'),
  modalTitleInput: document.getElementById('modalTitleInput'),
  modalContentInput: document.getElementById('modalContentInput'),
  modalColorGroup: document.getElementById('modalColorGroup'),
  modalPinCheck: document.getElementById('modalPinCheck'),
  modalTagsContainer: document.getElementById('modalTagsContainer'),
  modalTagInput: document.getElementById('modalTagInput'),
  modalSourceGroup: document.getElementById('modalSourceGroup'),
  modalSourceLink: document.getElementById('modalSourceLink'),
  btnModalDelete: document.getElementById('btnModalDelete'),
  btnModalCancel: document.getElementById('btnModalCancel'),
  btnModalSave: document.getElementById('btnModalSave'),

  // Export Modal
  exportModal: document.getElementById('exportModal'),
  btnExportModalClose: document.getElementById('btnExportModalClose'),
  btnExportJson: document.getElementById('btnExportJson'),
  btnExportMarkdown: document.getElementById('btnExportMarkdown'),

  toastContainer: document.getElementById('dashToastContainer')
};

// Initial setup
document.addEventListener('DOMContentLoaded', async () => {
  await initSettings();
  await refreshData();
  setupEventListeners();
});

async function initSettings() {
  state.settings = await getSettings();
  applyTheme(state.settings.theme);
}

function applyTheme(theme) {
  state.settings.theme = theme;
  document.body.className = theme === 'light' ? 'theme-light' : 'theme-dark';
}

async function refreshData() {
  state.notes = await getNotes();
  updateStatsAndBadges();
  await renderSidebarTags();
  applyFiltersAndSort();
}

function updateStatsAndBadges() {
  const total = state.notes.length;
  const pinned = state.notes.filter(n => n.isPinned).length;
  const clips = state.notes.filter(n => n.sourceUrl || (n.tags && n.tags.includes('Web Clip'))).length;

  let totalWords = 0;
  state.notes.forEach(n => {
    totalWords += getStats(n.content || '').words;
  });

  elements.statTotalNotes.textContent = total;
  elements.statPinnedNotes.textContent = pinned;
  elements.statWebClips.textContent = clips;
  elements.statTotalWords.textContent = totalWords.toLocaleString();

  elements.badgeAllCount.textContent = total;
  elements.badgePinnedCount.textContent = pinned;
  elements.badgeClipsCount.textContent = clips;
}

async function renderSidebarTags() {
  const tags = await getAllTags();
  elements.sidebarTagsList.innerHTML = '';

  if (tags.length === 0) {
    const emptyPill = document.createElement('div');
    emptyPill.style.fontSize = '11px';
    emptyPill.style.color = 'var(--text-dim)';
    emptyPill.style.padding = '4px 8px';
    emptyPill.textContent = 'No tags created yet';
    elements.sidebarTagsList.appendChild(emptyPill);
    return;
  }

  tags.forEach(tag => {
    const count = state.notes.filter(n => n.tags && n.tags.includes(tag)).length;
    const item = document.createElement('div');
    const isActive = state.activeFilter === `tag:${tag}`;
    item.className = `tag-nav-item ${isActive ? 'active' : ''}`;
    item.innerHTML = `
      <span>#${escapeHtml(tag)}</span>
      <span class="nav-badge">${count}</span>
    `;
    item.addEventListener('click', () => {
      setFilter(`tag:${tag}`);
    });
    elements.sidebarTagsList.appendChild(item);
  });
}

function setFilter(filter) {
  state.activeFilter = filter;

  // Update active class on views
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
    if (btn.dataset.filter === filter) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  // Update tag active state
  document.querySelectorAll('.tag-nav-item').forEach(el => {
    const tagText = el.querySelector('span').textContent.replace('#', '');
    if (filter === `tag:${tagText}`) {
      el.classList.add('active');
    } else {
      el.classList.remove('active');
    }
  });

  // Update Header title
  if (filter === 'all') {
    elements.currentViewTitle.textContent = 'All Notes';
  } else if (filter === 'pinned') {
    elements.currentViewTitle.textContent = 'Pinned Notes ⭐';
  } else if (filter === 'webclips') {
    elements.currentViewTitle.textContent = 'Web Clips 🌐';
  } else if (filter.startsWith('tag:')) {
    elements.currentViewTitle.textContent = `Tag: #${filter.replace('tag:', '')}`;
  }

  applyFiltersAndSort();
}

function applyFiltersAndSort() {
  const q = state.searchQuery.trim().toLowerCase();

  state.filteredNotes = state.notes.filter(note => {
    if (state.activeFilter === 'pinned' && !note.isPinned) return false;
    if (state.activeFilter === 'webclips' && !note.sourceUrl && !(note.tags && note.tags.includes('Web Clip'))) return false;
    if (state.activeFilter.startsWith('tag:')) {
      const targetTag = state.activeFilter.replace('tag:', '');
      if (!note.tags || !note.tags.includes(targetTag)) return false;
    }

    if (q) {
      const matchTitle = (note.title || '').toLowerCase().includes(q);
      const matchContent = (note.content || '').toLowerCase().includes(q);
      const matchTags = (note.tags || []).some(t => t.toLowerCase().includes(q));
      const matchSource = (note.sourceTitle || '' + note.sourceUrl || '').toLowerCase().includes(q);
      return matchTitle || matchContent || matchTags || matchSource;
    }

    return true;
  });

  // Sorting
  state.filteredNotes.sort((a, b) => {
    // Keep pinned on top in all views unless sorting by title
    if (state.sortBy !== 'title' && a.isPinned !== b.isPinned) {
      return b.isPinned ? 1 : -1;
    }

    if (state.sortBy === 'created') {
      return (b.createdAt || 0) - (a.createdAt || 0);
    } else if (state.sortBy === 'title') {
      return (a.title || '').localeCompare(b.title || '');
    } else {
      // updated (default)
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    }
  });

  elements.currentViewSub.textContent = `Displaying ${state.filteredNotes.length} ${state.filteredNotes.length === 1 ? 'note' : 'notes'}`;
  renderDashboardCards();
}

function renderDashboardCards() {
  const container = elements.dashboardNotesContainer;
  container.innerHTML = '';

  if (state.filteredNotes.length === 0) {
    elements.dashEmptyState.style.display = 'flex';
    return;
  }

  elements.dashEmptyState.style.display = 'none';

  state.filteredNotes.forEach(note => {
    const card = document.createElement('div');
    card.className = `dash-note-card color-${note.color || 'indigo'}`;

    // Top
    const top = document.createElement('div');
    top.className = 'card-top';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'card-title-wrap';

    if (note.isPinned) {
      const pin = document.createElement('span');
      pin.textContent = '📌';
      titleWrap.appendChild(pin);
    }

    const title = document.createElement('div');
    title.className = 'card-title';
    title.textContent = note.title || 'Untitled Note';
    titleWrap.appendChild(title);
    top.appendChild(titleWrap);
    card.appendChild(top);

    // Body
    const body = document.createElement('div');
    body.className = 'dash-note-body';
    body.innerHTML = renderSafeMarkdown(note.content, note.id);
    card.appendChild(body);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'dash-note-footer';

    const tagsWrap = document.createElement('div');
    tagsWrap.className = 'card-tags';
    if (note.tags && note.tags.length > 0) {
      note.tags.slice(0, 3).forEach(t => {
        const pill = document.createElement('span');
        pill.className = 'card-tag-pill';
        pill.textContent = `#${t}`;
        tagsWrap.appendChild(pill);
      });
      if (note.tags.length > 3) {
        const more = document.createElement('span');
        more.className = 'card-tag-pill';
        more.textContent = `+${note.tags.length - 3}`;
        tagsWrap.appendChild(more);
      }
    }
    footer.appendChild(tagsWrap);

    const dateSpan = document.createElement('span');
    dateSpan.className = 'card-date';
    dateSpan.textContent = formatTimeAgo(note.updatedAt || note.createdAt);
    dateSpan.title = formatFullDate(note.updatedAt || note.createdAt);
    footer.appendChild(dateSpan);

    card.appendChild(footer);

    // Card click opens modal editor
    card.addEventListener('click', () => {
      openNoteModal(note);
    });

    container.appendChild(card);
  });
}

// Modal Editor functions
function openNoteModal(note = null) {
  if (note) {
    state.editingNoteId = note.id;
    elements.modalHeaderTitle.textContent = 'Edit Note';
    elements.modalTitleInput.value = note.title || '';
    elements.modalContentInput.value = note.content || '';
    setModalColor(note.color || 'indigo');
    elements.modalPinCheck.checked = Boolean(note.isPinned);
    state.modalTags = new Set(note.tags || []);
    elements.btnModalDelete.style.display = 'inline-block';

    if (note.sourceUrl) {
      elements.modalSourceGroup.style.display = 'flex';
      elements.modalSourceLink.href = note.sourceUrl;
      elements.modalSourceLink.textContent = note.sourceTitle || note.sourceUrl;
    } else {
      elements.modalSourceGroup.style.display = 'none';
    }
  } else {
    // New Note
    state.editingNoteId = null;
    elements.modalHeaderTitle.textContent = 'New Note';
    elements.modalTitleInput.value = '';
    elements.modalContentInput.value = '';
    setModalColor('indigo');
    elements.modalPinCheck.checked = false;
    state.modalTags = new Set();
    elements.modalSourceGroup.style.display = 'none';
    elements.btnModalDelete.style.display = 'none';
  }

  renderModalTags();
  elements.noteModal.style.display = 'flex';
  elements.modalTitleInput.focus();
}

function closeNoteModal() {
  elements.noteModal.style.display = 'none';
  state.editingNoteId = null;
}

function setModalColor(color) {
  state.modalColor = color;
  elements.modalColorGroup.querySelectorAll('.color-dot').forEach(dot => {
    if (dot.dataset.color === color) {
      dot.classList.add('active');
    } else {
      dot.classList.remove('active');
    }
  });
}

function renderModalTags() {
  elements.modalTagsContainer.innerHTML = '';
  state.modalTags.forEach(tag => {
    const chip = document.createElement('span');
    chip.className = 'card-tag-pill';
    chip.style.display = 'inline-flex';
    chip.style.alignItems = 'center';
    chip.style.gap = '4px';
    chip.innerHTML = `
      <span>#${escapeHtml(tag)}</span>
      <span style="cursor: pointer; font-weight: bold;" data-tag="${escapeHtml(tag)}">×</span>
    `;
    chip.querySelector('span:last-child').addEventListener('click', () => {
      state.modalTags.delete(tag);
      renderModalTags();
    });
    elements.modalTagsContainer.appendChild(chip);
  });
}

async function handleModalSave() {
  const title = elements.modalTitleInput.value.trim();
  const content = elements.modalContentInput.value.trim();

  if (!title && !content) {
    showDashToast('Please enter a title or note text', 'info');
    elements.modalContentInput.focus();
    return;
  }

  const noteData = {
    id: state.editingNoteId || undefined,
    title,
    content,
    color: state.modalColor,
    tags: Array.from(state.modalTags),
    isPinned: elements.modalPinCheck.checked
  };

  await saveNote(noteData);
  closeNoteModal();
  await refreshData();
  showDashToast('Note saved successfully! ✨', 'success');
}

async function handleModalDelete() {
  if (!state.editingNoteId) return;
  if (!confirm('Are you sure you want to delete this note?')) return;

  await deleteNote(state.editingNoteId);
  closeNoteModal();
  await refreshData();
  showDashToast('Note deleted', 'info');
}

// Formatting Toolbar inside modal
function applyModalFormatting(action) {
  const textarea = elements.modalContentInput;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const val = textarea.value;
  const selected = val.substring(start, end);

  let replacement = '';
  let offset = 0;

  switch (action) {
    case 'bold':
      replacement = `**${selected || 'bold text'}**`;
      offset = selected ? replacement.length : 2;
      break;
    case 'italic':
      replacement = `*${selected || 'italic text'}*`;
      offset = selected ? replacement.length : 1;
      break;
    case 'checklist':
      replacement = `- [ ] ${selected || 'task'}\n`;
      offset = replacement.length;
      break;
    case 'bullet':
      replacement = `- ${selected || 'item'}\n`;
      offset = replacement.length;
      break;
    case 'quote':
      replacement = `> ${selected || 'quote'}\n`;
      offset = replacement.length;
      break;
    case 'code':
      replacement = selected.includes('\n') ? `\`\`\`\n${selected}\n\`\`\`\n` : `\`${selected || 'code'}\``;
      offset = replacement.length;
      break;
    case 'link':
      replacement = `[${selected || 'link text'}](https://)`;
      offset = replacement.length;
      break;
  }

  textarea.value = val.substring(0, start) + replacement + val.substring(end);
  textarea.focus();
  textarea.setSelectionRange(start + offset, start + offset);
}

// Export Tools
async function triggerJsonExport() {
  const jsonStr = await exportNotesAsJson();
  downloadBlob(jsonStr, `notecraft-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  elements.exportModal.style.display = 'none';
  showDashToast('JSON backup downloaded! 📦', 'success');
}

async function triggerMarkdownExport() {
  const mdStr = await exportNotesAsMarkdown();
  downloadBlob(mdStr, `notecraft-notes-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown');
  elements.exportModal.style.display = 'none';
  showDashToast('Markdown notes exported! 📄', 'success');
}

function downloadBlob(content, filename, contentType) {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Import Tools
async function handleImportFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const result = await importNotesFromJson(e.target.result);
      await refreshData();
      showDashToast(`Successfully imported ${result.imported} notes! 🎉`, 'success');
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    }
  };
  reader.readAsText(file);
}

function showDashToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.style.padding = '10px 16px';
  toast.style.background = 'var(--bg-card)';
  toast.style.border = '1px solid var(--border-color)';
  toast.style.borderRadius = 'var(--radius-md)';
  toast.style.color = 'var(--text-main)';
  toast.style.fontSize = '13px';
  toast.style.boxShadow = 'var(--shadow-lg)';
  toast.style.borderLeft = type === 'success' ? '3px solid var(--accent-emerald)' : '3px solid var(--primary)';
  toast.textContent = message;

  elements.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

function setupEventListeners() {
  // New note button
  elements.btnNewNoteModal.addEventListener('click', () => openNoteModal(null));

  // Sidebar navigation
  elements.sidebarNav.addEventListener('click', (e) => {
    const item = e.target.closest('.nav-item');
    if (!item) return;
    setFilter(item.dataset.filter);
  });

  // Theme switch
  elements.btnToggleTheme.addEventListener('click', async () => {
    const newTheme = state.settings.theme === 'dark' ? 'light' : 'dark';
    applyTheme(newTheme);
    await updateSettings({ theme: newTheme });
  });

  // Search input
  elements.dashSearchInput.addEventListener('input', () => {
    state.searchQuery = elements.dashSearchInput.value;
    elements.btnDashClearSearch.style.display = state.searchQuery ? 'block' : 'none';
    applyFiltersAndSort();
  });

  elements.btnDashClearSearch.addEventListener('click', () => {
    elements.dashSearchInput.value = '';
    state.searchQuery = '';
    elements.btnDashClearSearch.style.display = 'none';
    applyFiltersAndSort();
    elements.dashSearchInput.focus();
  });

  // Sort dropdown
  elements.sortSelect.addEventListener('change', () => {
    state.sortBy = elements.sortSelect.value;
    applyFiltersAndSort();
  });

  // Layout toggles
  elements.btnLayoutGrid.addEventListener('click', () => {
    state.layout = 'grid';
    elements.btnLayoutGrid.classList.add('active');
    elements.btnLayoutList.classList.remove('active');
    elements.dashboardNotesContainer.className = 'notes-display-grid';
  });

  elements.btnLayoutList.addEventListener('click', () => {
    state.layout = 'list';
    elements.btnLayoutList.classList.add('active');
    elements.btnLayoutGrid.classList.remove('active');
    elements.dashboardNotesContainer.className = 'notes-display-list';
  });

  // Modal actions
  elements.btnModalClose.addEventListener('click', closeNoteModal);
  elements.btnModalCancel.addEventListener('click', closeNoteModal);
  elements.btnModalSave.addEventListener('click', handleModalSave);
  elements.btnModalDelete.addEventListener('click', handleModalDelete);

  // Modal Formatting buttons
  document.querySelectorAll('.btn-modal-tool').forEach(btn => {
    btn.addEventListener('click', () => applyModalFormatting(btn.dataset.action));
  });

  // Modal color dot clicks
  elements.modalColorGroup.addEventListener('click', (e) => {
    const dot = e.target.closest('.color-dot');
    if (!dot) return;
    setModalColor(dot.dataset.color);
  });

  // Modal tag input
  elements.modalTagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const val = elements.modalTagInput.value.trim().replace(/^#/, '');
      if (val) {
        state.modalTags.add(val);
        renderModalTags();
        elements.modalTagInput.value = '';
      }
    }
  });

  // Export Modal
  elements.btnExportMenu.addEventListener('click', () => {
    elements.exportModal.style.display = 'flex';
  });
  elements.btnExportModalClose.addEventListener('click', () => {
    elements.exportModal.style.display = 'none';
  });
  elements.btnExportJson.addEventListener('click', triggerJsonExport);
  elements.btnExportMarkdown.addEventListener('click', triggerMarkdownExport);

  // Import file
  elements.importFileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleImportFile(e.target.files[0]);
    }
  });

  // Keyboard escape closes modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (elements.noteModal.style.display === 'flex') closeNoteModal();
      if (elements.exportModal.style.display === 'flex') elements.exportModal.style.display = 'none';
    }
  });
}
