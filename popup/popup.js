/**
 * NoteCraft - Popup Logic Controller
 * Handles user interactions, drafting, rendering notes, markdown checklists, and tab attachments.
 */

import {
  getNotes,
  saveNote,
  deleteNote,
  undoDeleteNote,
  togglePin,
  toggleChecklistItem,
  getAllTags,
  getDraft,
  saveDraft,
  clearDraft,
  getSettings,
  updateSettings
} from '../shared/storage.js';

import {
  formatTimeAgo,
  formatFullDate,
  getDomain,
  renderSafeMarkdown,
  getStats,
  escapeHtml
} from '../shared/utils.js';

// Application State
const state = {
  notes: [],
  filteredNotes: [],
  activeFilter: 'all', // 'all' | 'pinned' | 'webclips' | tagName
  searchQuery: '',
  editingNoteId: null,
  selectedColor: 'indigo',
  tags: new Set(),
  activeTabInfo: null,
  isTabAttached: false,
  settings: { theme: 'dark' }
};

// DOM Elements
const elements = {
  app: document.getElementById('app'),
  btnToggleTheme: document.getElementById('btnToggleTheme'),
  btnToggleComposer: document.getElementById('btnToggleComposer'),
  btnOpenDashboard: document.getElementById('btnOpenDashboard'),
  headerNotesCount: document.getElementById('headerNotesCount'),
  
  composerSection: document.getElementById('composerSection'),
  tabContextBar: document.getElementById('tabContextBar'),
  tabFavicon: document.getElementById('tabFavicon'),
  tabTitle: document.getElementById('tabTitle'),
  btnAttachTab: document.getElementById('btnAttachTab'),
  btnAttachTabText: document.getElementById('btnAttachTabText'),

  noteTitleInput: document.getElementById('noteTitleInput'),
  noteContentInput: document.getElementById('noteContentInput'),
  composerWordCount: document.getElementById('composerWordCount'),
  colorPickerGroup: document.getElementById('colorPickerGroup'),
  notePinCheck: document.getElementById('notePinCheck'),

  composerTagsContainer: document.getElementById('composerTagsContainer'),
  tagQuickInput: document.getElementById('tagQuickInput'),

  btnSaveNote: document.getElementById('btnSaveNote'),
  btnSaveNoteText: document.getElementById('btnSaveNoteText'),
  btnClearComposer: document.getElementById('btnClearComposer'),
  btnCancelEdit: document.getElementById('btnCancelEdit'),

  searchInput: document.getElementById('searchInput'),
  btnClearSearch: document.getElementById('btnClearSearch'),
  filterChipsRow: document.getElementById('filterChipsRow'),
  notesFeed: document.getElementById('notesFeed'),

  emptyState: document.getElementById('emptyState'),
  emptyStateTitle: document.getElementById('emptyStateTitle'),
  emptyStateSubtitle: document.getElementById('emptyStateSubtitle'),
  btnEmptyCreate: document.getElementById('btnEmptyCreate'),

  toastContainer: document.getElementById('toastContainer')
};

// Initialize Application
document.addEventListener('DOMContentLoaded', async () => {
  await initSettingsAndTheme();
  await detectActiveTab();
  await loadNotes();
  await restoreDraftOrSetup();
  setupEventListeners();
});

/**
 * Load settings and configure theme
 */
async function initSettingsAndTheme() {
  state.settings = await getSettings();
  applyTheme(state.settings.theme);
}

function applyTheme(theme) {
  state.settings.theme = theme;
  document.body.className = theme === 'light' ? 'theme-light' : 'theme-dark';
}

/**
 * Detect current active tab in Chrome
 */
async function detectActiveTab() {
  try {
    if (typeof chrome === 'undefined' || !chrome.tabs) return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
      state.activeTabInfo = {
        title: tab.title || 'Current Webpage',
        url: tab.url,
        favIconUrl: tab.favIconUrl || ''
      };

      elements.tabContextBar.style.display = 'flex';
      elements.tabTitle.textContent = state.activeTabInfo.title;
      elements.tabTitle.title = state.activeTabInfo.title;

      if (state.activeTabInfo.favIconUrl) {
        elements.tabFavicon.src = state.activeTabInfo.favIconUrl;
        elements.tabFavicon.style.display = 'block';
      } else {
        elements.tabFavicon.style.display = 'none';
      }
    }
  } catch (err) {
    console.warn('Could not query active tab:', err);
  }
}

/**
 * Load notes from storage and refresh UI
 */
async function loadNotes() {
  state.notes = await getNotes();
  updateHeaderStats();
  await renderFilterChips();
  applyFiltersAndRender();
}

/**
 * Update header note count
 */
function updateHeaderStats() {
  const count = state.notes.length;
  elements.headerNotesCount.textContent = count === 1 ? '1 note' : `${count} notes`;
}

/**
 * Render dynamic filter chips (All, Pinned, Webclips + User Tags)
 */
async function renderFilterChips() {
  const tags = await getAllTags();
  
  // Clear extra tag chips beyond standard ones
  const standardChips = `
    <button class="chip ${state.activeFilter === 'all' ? 'active' : ''}" data-filter="all">All</button>
    <button class="chip ${state.activeFilter === 'pinned' ? 'active' : ''}" data-filter="pinned">⭐ Pinned</button>
    <button class="chip ${state.activeFilter === 'webclips' ? 'active' : ''}" data-filter="webclips">🌐 Web Clips</button>
  `;

  const tagChips = tags.map(tag => {
    const isActive = state.activeFilter === `tag:${tag}`;
    return `<button class="chip ${isActive ? 'active' : ''}" data-filter="tag:${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`;
  }).join('');

  elements.filterChipsRow.innerHTML = standardChips + tagChips;
}

/**
 * Filter notes based on current tab filter and search query
 */
function applyFiltersAndRender() {
  const q = state.searchQuery.trim().toLowerCase();

  state.filteredNotes = state.notes.filter(note => {
    // 1. Tag / Category Filter
    if (state.activeFilter === 'pinned' && !note.isPinned) return false;
    if (state.activeFilter === 'webclips' && !note.sourceUrl && !note.tags.includes('Web Clip')) return false;
    if (state.activeFilter.startsWith('tag:')) {
      const targetTag = state.activeFilter.replace('tag:', '');
      if (!note.tags.includes(targetTag)) return false;
    }

    // 2. Search query match (title, content, tags, sourceUrl)
    if (q) {
      const matchTitle = (note.title || '').toLowerCase().includes(q);
      const matchContent = (note.content || '').toLowerCase().includes(q);
      const matchTags = (note.tags || []).some(t => t.toLowerCase().includes(q));
      const matchSource = (note.sourceTitle || '' + note.sourceUrl || '').toLowerCase().includes(q);
      return matchTitle || matchContent || matchTags || matchSource;
    }

    return true;
  });

  // Sort: Pinned notes first, then latest updated
  state.filteredNotes.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return b.isPinned ? 1 : -1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });

  renderNotesFeed();
}

/**
 * Render notes cards into the feed
 */
function renderNotesFeed() {
  elements.notesFeed.innerHTML = '';

  if (state.filteredNotes.length === 0) {
    elements.emptyState.style.display = 'flex';
    if (state.searchQuery) {
      elements.emptyStateTitle.textContent = 'No matching notes';
      elements.emptyStateSubtitle.textContent = `No notes matched "${state.searchQuery}". Try a different keyword or filter.`;
    } else if (state.activeFilter !== 'all') {
      elements.emptyStateTitle.textContent = 'No notes in this view';
      elements.emptyStateSubtitle.textContent = 'Switch to "All" or create a new note with this tag.';
    } else {
      elements.emptyStateTitle.textContent = 'Capture your first note';
      elements.emptyStateSubtitle.textContent = 'Write a thought above or right-click any webpage text to clip it directly!';
    }
    return;
  }

  elements.emptyState.style.display = 'none';

  state.filteredNotes.forEach(note => {
    const card = createNoteCardElement(note);
    elements.notesFeed.appendChild(card);
  });
}

/**
 * Create a DOM card for a note
 * @param {Object} note 
 * @returns {HTMLElement}
 */
function createNoteCardElement(note) {
  const card = document.createElement('article');
  card.className = `note-card color-${note.color || 'indigo'}`;
  card.dataset.id = note.id;

  // Header
  const header = document.createElement('div');
  header.className = 'note-card-header';

  const titleGroup = document.createElement('div');
  titleGroup.className = 'note-card-title-group';

  if (note.isPinned) {
    const pinBadge = document.createElement('span');
    pinBadge.className = 'note-pin-badge';
    pinBadge.textContent = '📌';
    pinBadge.title = 'Pinned note';
    titleGroup.appendChild(pinBadge);
  }

  const titleEl = document.createElement('h3');
  titleEl.className = 'note-card-title';
  titleEl.textContent = note.title || 'Untitled Note';
  titleGroup.appendChild(titleEl);
  header.appendChild(titleGroup);

  // Card Action Buttons
  const actions = document.createElement('div');
  actions.className = 'note-card-actions';

  // Copy button
  const btnCopy = document.createElement('button');
  btnCopy.className = 'btn-card-action';
  btnCopy.title = 'Copy Note Content';
  btnCopy.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
    </svg>
  `;
  btnCopy.addEventListener('click', (e) => {
    e.stopPropagation();
    copyNoteToClipboard(note);
  });
  actions.appendChild(btnCopy);

  // Pin toggle button
  const btnPin = document.createElement('button');
  btnPin.className = 'btn-card-action';
  btnPin.title = note.isPinned ? 'Unpin note' : 'Pin note to top';
  btnPin.innerHTML = note.isPinned ? '⭐' : '☆';
  btnPin.addEventListener('click', async (e) => {
    e.stopPropagation();
    await togglePin(note.id);
    await loadNotes();
    showToast(note.isPinned ? 'Note unpinned' : 'Note pinned to top 📌');
  });
  actions.appendChild(btnPin);

  // Edit button
  const btnEdit = document.createElement('button');
  btnEdit.className = 'btn-card-action';
  btnEdit.title = 'Edit Note';
  btnEdit.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
    </svg>
  `;
  btnEdit.addEventListener('click', (e) => {
    e.stopPropagation();
    startEditingNote(note);
  });
  actions.appendChild(btnEdit);

  // Delete button
  const btnDel = document.createElement('button');
  btnDel.className = 'btn-card-action btn-delete';
  btnDel.title = 'Delete Note';
  btnDel.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="3 6 5 6 21 6"></polyline>
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
    </svg>
  `;
  btnDel.addEventListener('click', async (e) => {
    e.stopPropagation();
    await handleDeleteNote(note.id);
  });
  actions.appendChild(btnDel);

  header.appendChild(actions);
  card.appendChild(header);

  // Body / Markdown Content
  const body = document.createElement('div');
  body.className = 'note-card-body';
  body.innerHTML = renderSafeMarkdown(note.content, note.id);
  card.appendChild(body);

  // Source Web Link if any
  if (note.sourceUrl) {
    const domain = getDomain(note.sourceUrl);
    const sourceLink = document.createElement('a');
    sourceLink.className = 'note-source-pill';
    sourceLink.href = note.sourceUrl;
    sourceLink.target = '_blank';
    sourceLink.rel = 'noopener noreferrer';
    sourceLink.title = `Source: ${note.sourceTitle || note.sourceUrl}`;

    if (note.sourceFavicon) {
      const fav = document.createElement('img');
      fav.className = 'source-icon';
      fav.src = note.sourceFavicon;
      sourceLink.appendChild(fav);
    }

    const textSpan = document.createElement('span');
    textSpan.textContent = domain ? `🌐 ${domain}` : '🌐 Web Clip';
    sourceLink.appendChild(textSpan);
    card.appendChild(sourceLink);
  }

  // Footer (Tags & Timestamp)
  const footer = document.createElement('div');
  footer.className = 'note-card-footer';

  const tagsList = document.createElement('div');
  tagsList.className = 'note-tags-list';
  if (Array.isArray(note.tags) && note.tags.length > 0) {
    note.tags.forEach(t => {
      const tagChip = document.createElement('span');
      tagChip.className = 'note-tag';
      tagChip.textContent = `#${t}`;
      tagChip.addEventListener('click', (e) => {
        e.stopPropagation();
        setFilter(`tag:${t}`);
      });
      tagsList.appendChild(tagChip);
    });
  }
  footer.appendChild(tagsList);

  const timeEl = document.createElement('span');
  timeEl.className = 'note-timestamp';
  timeEl.textContent = formatTimeAgo(note.updatedAt || note.createdAt);
  timeEl.title = formatFullDate(note.updatedAt || note.createdAt);
  footer.appendChild(timeEl);

  card.appendChild(footer);

  return card;
}

/**
 * Handle checklist interactive item clicks
 */
elements.notesFeed.addEventListener('click', async (e) => {
  const checkItem = e.target.closest('.nc-checklist-item');
  if (!checkItem) return;

  const noteId = checkItem.dataset.noteId;
  const lineIndex = parseInt(checkItem.dataset.lineIndex, 10);
  if (!noteId || isNaN(lineIndex)) return;

  const updatedNote = await toggleChecklistItem(noteId, lineIndex);
  if (updatedNote) {
    await loadNotes();
  }
});

/**
 * Start editing a note in the composer
 * @param {Object} note 
 */
function startEditingNote(note) {
  state.editingNoteId = note.id;
  elements.noteTitleInput.value = note.title || '';
  elements.noteContentInput.value = note.content || '';
  selectColor(note.color || 'indigo');
  elements.notePinCheck.checked = Boolean(note.isPinned);

  state.tags = new Set(note.tags || []);
  renderComposerTags();

  // If note had source context, configure attachment
  if (note.sourceUrl) {
    state.isTabAttached = true;
    updateAttachTabButtonState();
  }

  elements.btnSaveNoteText.textContent = 'Update Note';
  elements.btnCancelEdit.style.display = 'inline-block';
  elements.composerSection.classList.remove('is-collapsed');
  updateWordCount();

  elements.noteContentInput.focus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Cancel editing mode and revert to fresh composer or saved draft
 */
async function cancelEditing() {
  state.editingNoteId = null;
  elements.btnSaveNoteText.textContent = 'Save Note';
  elements.btnCancelEdit.style.display = 'none';
  await restoreDraftOrSetup();
}

/**
 * Copy note text to clipboard
 * @param {Object} note 
 */
async function copyNoteToClipboard(note) {
  const parts = [];
  if (note.title) parts.push(note.title);
  if (note.content) parts.push(note.content);
  if (note.sourceUrl) parts.push(`Source: ${note.sourceUrl}`);
  const text = parts.join('\n\n');

  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied note to clipboard! 📋', 'success');
  } catch (err) {
    console.error('Copy failed:', err);
    showToast('Could not copy to clipboard', 'info');
  }
}

/**
 * Handle deleting a note with undo option
 * @param {string} noteId 
 */
async function handleDeleteNote(noteId) {
  const deleted = await deleteNote(noteId);
  if (deleted) {
    await loadNotes();
    showToast('Note deleted', 'info', {
      actionLabel: 'Undo',
      onAction: async () => {
        await undoDeleteNote();
        await loadNotes();
        showToast('Note restored! ✓', 'success');
      }
    });
  }
}

/**
 * Save or Update note from Composer
 */
async function handleSaveNote() {
  const title = elements.noteTitleInput.value.trim();
  const content = elements.noteContentInput.value.trim();

  if (!title && !content) {
    showToast('Please enter a title or note text', 'info');
    elements.noteContentInput.focus();
    return;
  }

  const noteData = {
    id: state.editingNoteId || undefined,
    title,
    content,
    color: state.selectedColor,
    tags: Array.from(state.tags),
    isPinned: elements.notePinCheck.checked
  };

  // If web tab attached, add source metadata
  if (state.isTabAttached && state.activeTabInfo) {
    noteData.sourceUrl = state.activeTabInfo.url;
    noteData.sourceTitle = state.activeTabInfo.title;
    noteData.sourceFavicon = state.activeTabInfo.favIconUrl;
  }

  const saved = await saveNote(noteData);
  if (saved) {
    const isUpdate = Boolean(state.editingNoteId);
    showToast(isUpdate ? 'Note updated! ✓' : 'Note saved! ✨', 'success');

    // Reset composer
    state.editingNoteId = null;
    elements.btnSaveNoteText.textContent = 'Save Note';
    elements.btnCancelEdit.style.display = 'none';
    clearComposerFields();
    await clearDraft();

    await loadNotes();
  }
}

/**
 * Clear composer inputs
 */
function clearComposerFields() {
  elements.noteTitleInput.value = '';
  elements.noteContentInput.value = '';
  elements.notePinCheck.checked = false;
  state.tags.clear();
  renderComposerTags();
  selectColor('indigo');
  state.isTabAttached = false;
  updateAttachTabButtonState();
  updateWordCount();
}

/**
 * Update composer word & character count
 */
function updateWordCount() {
  const text = elements.noteContentInput.value;
  const stats = getStats(text);
  elements.composerWordCount.textContent = `${stats.words} ${stats.words === 1 ? 'word' : 'words'} · ${stats.chars} chars`;
}

/**
 * Auto-save composer draft with debounce
 */
let draftTimeout = null;
function triggerDraftSave() {
  if (state.editingNoteId) return; // don't overwrite draft when editing existing note

  clearTimeout(draftTimeout);
  draftTimeout = setTimeout(async () => {
    const draft = {
      title: elements.noteTitleInput.value,
      content: elements.noteContentInput.value,
      color: state.selectedColor,
      tags: Array.from(state.tags),
      isPinned: elements.notePinCheck.checked,
      isTabAttached: state.isTabAttached
    };
    await saveDraft(draft);
  }, 300);
}

/**
 * Restore uncommitted draft or set initial composer state
 */
async function restoreDraftOrSetup() {
  if (state.editingNoteId) return;

  const draft = await getDraft();
  if (draft && (draft.title || draft.content || (draft.tags && draft.tags.length))) {
    elements.noteTitleInput.value = draft.title || '';
    elements.noteContentInput.value = draft.content || '';
    elements.notePinCheck.checked = Boolean(draft.isPinned);
    selectColor(draft.color || 'indigo');
    state.tags = new Set(draft.tags || []);
    renderComposerTags();
    state.isTabAttached = Boolean(draft.isTabAttached);
    updateAttachTabButtonState();
    updateWordCount();
  } else {
    clearComposerFields();
  }
}

/**
 * Formatting toolbar helper - inserts markdown syntax around or at selection
 * @param {string} action 
 */
function applyToolbarFormatting(action) {
  const textarea = elements.noteContentInput;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const val = textarea.value;
  const selected = val.substring(start, end);

  let replacement = '';
  let cursorOffset = 0;

  switch (action) {
    case 'bold':
      replacement = `**${selected || 'bold text'}**`;
      cursorOffset = selected ? replacement.length : 2;
      break;
    case 'italic':
      replacement = `*${selected || 'italic text'}*`;
      cursorOffset = selected ? replacement.length : 1;
      break;
    case 'checklist':
      replacement = `- [ ] ${selected || 'task'}\n`;
      cursorOffset = replacement.length;
      break;
    case 'bullet':
      replacement = `- ${selected || 'item'}\n`;
      cursorOffset = replacement.length;
      break;
    case 'quote':
      replacement = `> ${selected || 'quote'}\n`;
      cursorOffset = replacement.length;
      break;
    case 'code':
      if (selected.includes('\n')) {
        replacement = `\`\`\`\n${selected}\n\`\`\`\n`;
      } else {
        replacement = `\`${selected || 'code'}\``;
      }
      cursorOffset = replacement.length;
      break;
    case 'link':
      if (state.activeTabInfo && !selected) {
        replacement = `[${state.activeTabInfo.title}](${state.activeTabInfo.url})`;
      } else {
        replacement = `[${selected || 'link text'}](https://)`;
      }
      cursorOffset = replacement.length;
      break;
  }

  textarea.value = val.substring(0, start) + replacement + val.substring(end);
  textarea.focus();
  textarea.setSelectionRange(start + cursorOffset, start + cursorOffset);
  updateWordCount();
  triggerDraftSave();
}

/**
 * Color picker selection
 * @param {string} color 
 */
function selectColor(color) {
  state.selectedColor = color;
  const dots = elements.colorPickerGroup.querySelectorAll('.color-dot');
  dots.forEach(dot => {
    if (dot.dataset.color === color) {
      dot.classList.add('active');
    } else {
      dot.classList.remove('active');
    }
  });
}

/**
 * Render active composer tags
 */
function renderComposerTags() {
  elements.composerTagsContainer.innerHTML = '';
  state.tags.forEach(tag => {
    const chip = document.createElement('span');
    chip.className = 'composer-tag-chip';
    chip.innerHTML = `
      <span>#${escapeHtml(tag)}</span>
      <span class="remove-tag" data-tag="${escapeHtml(tag)}" title="Remove tag">×</span>
    `;
    elements.composerTagsContainer.appendChild(chip);
  });
}

/**
 * Add a tag to composer
 * @param {string} rawTag 
 */
function addTagToComposer(rawTag) {
  const clean = rawTag.trim().replace(/^#/, '');
  if (!clean) return;
  state.tags.add(clean);
  renderComposerTags();
  elements.tagQuickInput.value = '';
  triggerDraftSave();
}

/**
 * Update UI for Attach Page context button
 */
function updateAttachTabButtonState() {
  if (state.isTabAttached) {
    elements.btnAttachTab.classList.add('attached');
    elements.btnAttachTabText.textContent = 'Attached ✓';
  } else {
    elements.btnAttachTab.classList.remove('attached');
    elements.btnAttachTabText.textContent = 'Attach Page';
  }
}

/**
 * Set active filter and update chip UI
 * @param {string} filter 
 */
function setFilter(filter) {
  state.activeFilter = filter;
  const chips = elements.filterChipsRow.querySelectorAll('.chip');
  chips.forEach(c => {
    if (c.dataset.filter === filter) {
      c.classList.add('active');
    } else {
      c.classList.remove('active');
    }
  });
  applyFiltersAndRender();
}

/**
 * Toast Notification Helper
 * @param {string} message 
 * @param {'info'|'success'} type 
 * @param {{ actionLabel?: string, onAction?: Function }} options 
 */
function showToast(message, type = 'info', options = {}) {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const msgSpan = document.createElement('span');
  msgSpan.textContent = message;
  toast.appendChild(msgSpan);

  if (options.actionLabel && options.onAction) {
    const actionBtn = document.createElement('button');
    actionBtn.className = 'toast-action-btn';
    actionBtn.textContent = options.actionLabel;
    actionBtn.addEventListener('click', () => {
      options.onAction();
      toast.remove();
    });
    toast.appendChild(actionBtn);
  }

  elements.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'all 0.2s ease';
    setTimeout(() => toast.remove(), 200);
  }, 3200);
}

/**
 * Setup All Event Listeners
 */
function setupEventListeners() {
  // Theme Toggle
  elements.btnToggleTheme.addEventListener('click', async () => {
    const newTheme = state.settings.theme === 'dark' ? 'light' : 'dark';
    applyTheme(newTheme);
    await updateSettings({ theme: newTheme });
  });

  // Toggle Composer Open/Collapse
  elements.btnToggleComposer.addEventListener('click', () => {
    elements.composerSection.classList.toggle('is-collapsed');
    if (!elements.composerSection.classList.contains('is-collapsed')) {
      elements.noteContentInput.focus();
    }
  });

  // Open Dashboard in Full Tab
  elements.btnOpenDashboard.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      const url = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
        ? chrome.runtime.getURL('dashboard/dashboard.html')
        : '../dashboard/dashboard.html';
      window.open(url, '_blank');
    }
  });

  // Attach Current Page
  elements.btnAttachTab.addEventListener('click', () => {
    state.isTabAttached = !state.isTabAttached;
    updateAttachTabButtonState();
    triggerDraftSave();
  });

  // Composer Input listeners for auto-draft and word counts
  elements.noteTitleInput.addEventListener('input', triggerDraftSave);
  elements.noteContentInput.addEventListener('input', () => {
    updateWordCount();
    triggerDraftSave();
  });

  // Formatting Toolbar Buttons
  document.querySelectorAll('.btn-tool').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      applyToolbarFormatting(action);
    });
  });

  // Color picker dot clicks
  elements.colorPickerGroup.addEventListener('click', (e) => {
    const dot = e.target.closest('.color-dot');
    if (!dot) return;
    selectColor(dot.dataset.color);
    triggerDraftSave();
  });

  // Tag quick input
  elements.tagQuickInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTagToComposer(elements.tagQuickInput.value);
    }
  });

  // Remove tag from composer
  elements.composerTagsContainer.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.remove-tag');
    if (!removeBtn) return;
    state.tags.delete(removeBtn.dataset.tag);
    renderComposerTags();
    triggerDraftSave();
  });

  // Pin checkbox
  elements.notePinCheck.addEventListener('change', triggerDraftSave);

  // Save Note button
  elements.btnSaveNote.addEventListener('click', handleSaveNote);

  // Clear Composer
  elements.btnClearComposer.addEventListener('click', async () => {
    clearComposerFields();
    await clearDraft();
    showToast('Composer cleared');
  });

  // Cancel Edit
  elements.btnCancelEdit.addEventListener('click', cancelEditing);

  // Keyboard Shortcuts inside Composer (Ctrl+Enter or Cmd+Enter to save)
  const handleKeydownSave = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSaveNote();
    }
  };
  elements.noteTitleInput.addEventListener('keydown', handleKeydownSave);
  elements.noteContentInput.addEventListener('keydown', handleKeydownSave);

  // Global Keyboard shortcuts: '/' focuses search
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== elements.noteTitleInput && document.activeElement !== elements.noteContentInput && document.activeElement !== elements.searchInput) {
      e.preventDefault();
      elements.searchInput.focus();
    }
  });

  // Search input live filter
  elements.searchInput.addEventListener('input', () => {
    state.searchQuery = elements.searchInput.value;
    elements.btnClearSearch.style.display = state.searchQuery ? 'block' : 'none';
    applyFiltersAndRender();
  });

  // Clear search button
  elements.btnClearSearch.addEventListener('click', () => {
    elements.searchInput.value = '';
    state.searchQuery = '';
    elements.btnClearSearch.style.display = 'none';
    applyFiltersAndRender();
    elements.searchInput.focus();
  });

  // Filter chips click delegation
  elements.filterChipsRow.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    setFilter(chip.dataset.filter);
  });

  // Empty state CTA button
  elements.btnEmptyCreate.addEventListener('click', () => {
    elements.composerSection.classList.remove('is-collapsed');
    elements.noteContentInput.focus();
  });
}
