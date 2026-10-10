/**
 * NoteCraft - Chrome Storage Manager
 * Handles local storage persistence, note CRUD, tagging, search, export/import, and badge updates.
 */

import { generateId } from './utils.js';

const STORAGE_KEYS = {
  NOTES: 'notecraft_notes',
  DRAFT: 'notecraft_composer_draft',
  SETTINGS: 'notecraft_settings',
  LAST_DELETED: 'notecraft_last_deleted'
};

const DEFAULT_SETTINGS = {
  theme: 'dark',
  defaultColor: 'indigo',
  sortBy: 'updated', // 'updated' | 'created' | 'title'
  autoAttachTab: true
};

const isChromeStorageAvailable = typeof chrome !== 'undefined' && Boolean(chrome.storage) && Boolean(chrome.storage.local);

const storage = {
  async get(keys) {
    if (isChromeStorageAvailable) {
      return await chrome.storage.local.get(keys);
    }
    const res = {};
    const keyArr = Array.isArray(keys) ? keys : (typeof keys === 'string' ? [keys] : Object.keys(keys || {}));
    keyArr.forEach(k => {
      try {
        const val = localStorage.getItem(k);
        if (val !== null) res[k] = JSON.parse(val);
      } catch (e) {}
    });
    return res;
  },
  async set(items) {
    if (isChromeStorageAvailable) {
      await chrome.storage.local.set(items);
      return;
    }
    Object.entries(items).forEach(([k, v]) => {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    });
  },
  async remove(keys) {
    if (isChromeStorageAvailable) {
      await chrome.storage.local.remove(keys);
      return;
    }
    const keyArr = Array.isArray(keys) ? keys : [keys];
    keyArr.forEach(k => localStorage.removeItem(k));
  }
};

/**
 * Fetch all notes from chrome.storage.local
 * @returns {Promise<Array>}
 */
export async function getNotes() {
  try {
    const result = await storage.get(STORAGE_KEYS.NOTES);
    const notes = result[STORAGE_KEYS.NOTES] || [];
    return Array.isArray(notes) ? notes : [];
  } catch (error) {
    console.error('Failed to get notes:', error);
    return [];
  }
}

/**
 * Get note by ID
 * @param {string} id 
 * @returns {Promise<Object|null>}
 */
export async function getNoteById(id) {
  const notes = await getNotes();
  return notes.find(n => n.id === id) || null;
}

/**
 * Save (create or update) a note
 * @param {Object} noteData 
 * @returns {Promise<Object>}
 */
export async function saveNote(noteData) {
  const notes = await getNotes();
  const now = Date.now();
  let updatedNote;

  if (noteData.id) {
    // Update existing
    const index = notes.findIndex(n => n.id === noteData.id);
    if (index !== -1) {
      updatedNote = {
        ...notes[index],
        title: (noteData.title ?? notes[index].title).trim(),
        content: noteData.content ?? notes[index].content,
        color: noteData.color || notes[index].color || 'indigo',
        tags: Array.isArray(noteData.tags) ? sanitizeTags(noteData.tags) : notes[index].tags,
        isPinned: noteData.isPinned !== undefined ? Boolean(noteData.isPinned) : notes[index].isPinned,
        sourceUrl: noteData.sourceUrl !== undefined ? noteData.sourceUrl : notes[index].sourceUrl,
        sourceTitle: noteData.sourceTitle !== undefined ? noteData.sourceTitle : notes[index].sourceTitle,
        sourceFavicon: noteData.sourceFavicon !== undefined ? noteData.sourceFavicon : notes[index].sourceFavicon,
        updatedAt: now
      };
      notes[index] = updatedNote;
    } else {
      // If ID not found, treat as new
      updatedNote = createNewNoteObject(noteData, now);
      notes.unshift(updatedNote);
    }
  } else {
    // Create new note
    updatedNote = createNewNoteObject(noteData, now);
    notes.unshift(updatedNote);
  }

  await storage.set({ [STORAGE_KEYS.NOTES]: notes });
  await updateExtensionBadge(notes.length);
  return updatedNote;
}

function createNewNoteObject(data, timestamp) {
  return {
    id: generateId(),
    title: (data.title || '').trim(),
    content: data.content || '',
    color: data.color || 'indigo',
    tags: Array.isArray(data.tags) ? sanitizeTags(data.tags) : [],
    isPinned: Boolean(data.isPinned),
    sourceUrl: data.sourceUrl || '',
    sourceTitle: data.sourceTitle || '',
    sourceFavicon: data.sourceFavicon || '',
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function sanitizeTags(tags) {
  return Array.from(new Set(tags.map(t => String(t).trim()).filter(Boolean)));
}

/**
 * Delete a note by ID
 * @param {string} id 
 * @returns {Promise<Object|null>} Deleted note object for undo
 */
export async function deleteNote(id) {
  const notes = await getNotes();
  const index = notes.findIndex(n => n.id === id);
  if (index === -1) return null;

  const [deletedNote] = notes.splice(index, 1);
  await storage.set({ 
    [STORAGE_KEYS.NOTES]: notes,
    [STORAGE_KEYS.LAST_DELETED]: deletedNote
  });
  await updateExtensionBadge(notes.length);
  return deletedNote;
}

/**
 * Restore the last deleted note (Undo)
 * @returns {Promise<Object|null>} Restored note
 */
export async function undoDeleteNote() {
  const result = await storage.get(STORAGE_KEYS.LAST_DELETED);
  const noteToRestore = result[STORAGE_KEYS.LAST_DELETED];
  if (!noteToRestore) return null;

  const notes = await getNotes();
  notes.unshift(noteToRestore);
  await storage.set({
    [STORAGE_KEYS.NOTES]: notes,
    [STORAGE_KEYS.LAST_DELETED]: null
  });
  await updateExtensionBadge(notes.length);
  return noteToRestore;
}

/**
 * Toggle pin status
 * @param {string} id 
 * @returns {Promise<Object|null>}
 */
export async function togglePin(id) {
  const notes = await getNotes();
  const note = notes.find(n => n.id === id);
  if (!note) return null;

  note.isPinned = !note.isPinned;
  note.updatedAt = Date.now();
  await storage.set({ [STORAGE_KEYS.NOTES]: notes });
  return note;
}

/**
 * Toggle checklist item on a note line
 * @param {string} noteId 
 * @param {number} lineIndex 
 * @returns {Promise<Object|null>}
 */
export async function toggleChecklistItem(noteId, lineIndex) {
  const notes = await getNotes();
  const note = notes.find(n => n.id === noteId);
  if (!note) return null;

  const lines = note.content.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return null;

  const targetLine = lines[lineIndex];
  if (targetLine.includes('- [ ]')) {
    lines[lineIndex] = targetLine.replace('- [ ]', '- [x]');
  } else if (targetLine.includes('- [x]') || targetLine.includes('- [X]')) {
    lines[lineIndex] = targetLine.replace(/- \[[xX]\]/, '- [ ]');
  } else {
    return null;
  }

  note.content = lines.join('\n');
  note.updatedAt = Date.now();
  await storage.set({ [STORAGE_KEYS.NOTES]: notes });
  return note;
}

/**
 * Get distinct list of all tags across notes
 * @returns {Promise<string[]>}
 */
export async function getAllTags() {
  const notes = await getNotes();
  const tagsSet = new Set();
  notes.forEach(note => {
    if (Array.isArray(note.tags)) {
      note.tags.forEach(t => tagsSet.add(t));
    }
  });
  return Array.from(tagsSet).sort((a, b) => a.localeCompare(b));
}

/**
 * Save draft for the composer
 * @param {Object} draft 
 */
export async function saveDraft(draft) {
  await storage.set({ [STORAGE_KEYS.DRAFT]: draft });
}

/**
 * Get current saved draft
 * @returns {Promise<Object|null>}
 */
export async function getDraft() {
  const result = await storage.get(STORAGE_KEYS.DRAFT);
  return result[STORAGE_KEYS.DRAFT] || null;
}

/**
 * Clear composer draft
 */
export async function clearDraft() {
  await storage.remove(STORAGE_KEYS.DRAFT);
}

/**
 * Get user settings
 * @returns {Promise<Object>}
 */
export async function getSettings() {
  const result = await storage.get(STORAGE_KEYS.SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(result[STORAGE_KEYS.SETTINGS] || {}) };
}

/**
 * Update user settings
 * @param {Object} newSettings 
 * @returns {Promise<Object>}
 */
export async function updateSettings(newSettings) {
  const current = await getSettings();
  const updated = { ...current, ...newSettings };
  await storage.set({ [STORAGE_KEYS.SETTINGS]: updated });
  return updated;
}

/**
 * Update Chrome extension badge count
 * @param {number} count 
 */
export async function updateExtensionBadge(count) {
  if (typeof chrome === 'undefined' || !chrome.action) return;
  try {
    const text = count > 0 ? (count > 99 ? '99+' : String(count)) : '';
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color: '#6366f1' }); // Indigo
  } catch (err) {
    // Ignore in non-extension contexts
  }
}

/**
 * Export all notes to JSON string
 * @returns {Promise<string>}
 */
export async function exportNotesAsJson() {
  const notes = await getNotes();
  const settings = await getSettings();
  const exportData = {
    app: 'NoteCraft',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    notesCount: notes.length,
    settings,
    notes
  };
  return JSON.stringify(exportData, null, 2);
}

/**
 * Import notes from JSON string
 * @param {string} jsonString 
 * @returns {Promise<{ imported: number, total: number }>}
 */
export async function importNotesFromJson(jsonString) {
  const parsed = JSON.parse(jsonString);
  const importedNotes = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.notes) ? parsed.notes : []);

  if (!importedNotes.length) {
    throw new Error('No valid notes found in the imported file.');
  }

  const existingNotes = await getNotes();
  const existingIds = new Set(existingNotes.map(n => n.id));

  let addedCount = 0;
  for (const item of importedNotes) {
    if (!item || typeof item !== 'object') continue;
    // ensure title or content exists
    if (!item.title && !item.content) continue;

    const newNote = {
      id: (item.id && !existingIds.has(item.id)) ? item.id : generateId(),
      title: String(item.title || '').trim(),
      content: String(item.content || ''),
      color: ['slate', 'indigo', 'emerald', 'amber', 'rose', 'cyan', 'purple'].includes(item.color) ? item.color : 'indigo',
      tags: Array.isArray(item.tags) ? sanitizeTags(item.tags) : [],
      isPinned: Boolean(item.isPinned),
      sourceUrl: String(item.sourceUrl || ''),
      sourceTitle: String(item.sourceTitle || ''),
      sourceFavicon: String(item.sourceFavicon || ''),
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now()
    };

    existingNotes.unshift(newNote);
    existingIds.add(newNote.id);
    addedCount++;
  }

  await storage.set({ [STORAGE_KEYS.NOTES]: existingNotes });
  await updateExtensionBadge(existingNotes.length);
  return { imported: addedCount, total: existingNotes.length };
}

/**
 * Export all notes as a single Markdown document
 * @returns {Promise<string>}
 */
export async function exportNotesAsMarkdown() {
  const notes = await getNotes();
  let md = `# NoteCraft Notes Export\nExported on: ${new Date().toLocaleString()}\nTotal Notes: ${notes.length}\n\n---\n\n`;

  notes.forEach((note, idx) => {
    md += `## ${idx + 1}. ${note.title || 'Untitled Note'}\n`;
    md += `*Created: ${new Date(note.createdAt).toLocaleString()}*  \n`;
    if (note.tags && note.tags.length > 0) {
      md += `*Tags: ${note.tags.map(t => `#${t}`).join(', ')}*  \n`;
    }
    if (note.sourceUrl) {
      md += `*Source: [${note.sourceTitle || note.sourceUrl}](${note.sourceUrl})*  \n`;
    }
    md += `\n${note.content || '*(No content)*'}\n\n---\n\n`;
  });

  return md;
}
