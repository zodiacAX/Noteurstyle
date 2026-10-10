/**
 * NoteCraft - Background Service Worker (Manifest V3)
 * Manages Context Menus, Keyboard Shortcuts, and Extension Badges.
 */

const STORAGE_KEYS = {
  NOTES: 'notecraft_notes'
};

// Initialize Context Menus & Extension State on Install
chrome.runtime.onInstalled.addListener(async () => {
  // Clear any existing context menus before creating
  chrome.contextMenus.removeAll(() => {
    // 1. Right click selected text -> Save to NoteCraft
    chrome.contextMenus.create({
      id: 'notecraft-clip-selection',
      title: '📌 Add selection to NoteCraft',
      contexts: ['selection']
    });

    // 2. Right click anywhere on page -> Bookmark page to NoteCraft
    chrome.contextMenus.create({
      id: 'notecraft-clip-page',
      title: '🌐 Save page to NoteCraft',
      contexts: ['page']
    });
  });

  // Initialize or update badge count
  await refreshBadgeCount();
});

// Handle Context Menu Clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'notecraft-clip-selection') {
    const selectedText = (info.selectionText || '').trim();
    if (!selectedText) return;

    const pageTitle = (tab && tab.title) ? tab.title : 'Web Article';
    const pageUrl = (tab && tab.url) ? tab.url : '';
    const pageFavicon = (tab && tab.favIconUrl) ? tab.favIconUrl : '';

    const newNote = {
      id: 'nc_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8),
      title: `Clip: ${pageTitle.substring(0, 50)}${pageTitle.length > 50 ? '...' : ''}`,
      content: `> "${selectedText}"\n\n`,
      color: 'indigo',
      tags: ['Web Clip'],
      isPinned: false,
      sourceUrl: pageUrl,
      sourceTitle: pageTitle,
      sourceFavicon: pageFavicon,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await appendNote(newNote);
    await flashSuccessBadge();
  } else if (info.menuItemId === 'notecraft-clip-page') {
    if (!tab) return;
    const pageTitle = tab.title || 'Web Bookmark';
    const pageUrl = tab.url || '';
    const pageFavicon = tab.favIconUrl || '';

    const newNote = {
      id: 'nc_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8),
      title: `Link: ${pageTitle.substring(0, 50)}${pageTitle.length > 50 ? '...' : ''}`,
      content: `Read later: [${pageTitle}](${pageUrl})\n\n- [ ] Review page`,
      color: 'cyan',
      tags: ['Bookmarks'],
      isPinned: false,
      sourceUrl: pageUrl,
      sourceTitle: pageTitle,
      sourceFavicon: pageFavicon,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await appendNote(newNote);
    await flashSuccessBadge();
  }
});

// Handle Keyboard Shortcuts
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'quick-capture-page') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;

    const newNote = {
      id: 'nc_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8),
      title: `Quick Capture: ${tab.title ? tab.title.substring(0, 45) : 'Page'}`,
      content: `Captured from: [${tab.title || tab.url}](${tab.url})\n\n`,
      color: 'purple',
      tags: ['Quick Capture'],
      isPinned: false,
      sourceUrl: tab.url || '',
      sourceTitle: tab.title || '',
      sourceFavicon: tab.favIconUrl || '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await appendNote(newNote);
    await flashSuccessBadge();
  }
});

// Listen to storage changes to keep badge count synchronized across windows
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEYS.NOTES]) {
    const notes = changes[STORAGE_KEYS.NOTES].newValue || [];
    setBadge(notes.length);
  }
});

/**
 * Append note helper
 * @param {Object} note 
 */
async function appendNote(note) {
  const result = await chrome.storage.local.get(STORAGE_KEYS.NOTES);
  const notes = Array.isArray(result[STORAGE_KEYS.NOTES]) ? result[STORAGE_KEYS.NOTES] : [];
  notes.unshift(note);
  await chrome.storage.local.set({ [STORAGE_KEYS.NOTES]: notes });
}

/**
 * Update badge count from storage
 */
async function refreshBadgeCount() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.NOTES);
  const notes = Array.isArray(result[STORAGE_KEYS.NOTES]) ? result[STORAGE_KEYS.NOTES] : [];
  setBadge(notes.length);
}

/**
 * Set extension badge text
 * @param {number} count 
 */
function setBadge(count) {
  const text = count > 0 ? (count > 99 ? '99+' : String(count)) : '';
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: '#6366f1' }); // Indigo
}

/**
 * Flash visual checkmark on badge when a clip is saved
 */
async function flashSuccessBadge() {
  chrome.action.setBadgeText({ text: '✓' });
  chrome.action.setBadgeBackgroundColor({ color: '#10b981' }); // Emerald Green

  setTimeout(async () => {
    await refreshBadgeCount();
  }, 1600);
}
