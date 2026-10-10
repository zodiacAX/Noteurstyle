# NoteCraft 📝 — Smart Web Notes & Quick Capture Extension

**NoteCraft** is a modern, high-performance Chrome Extension (Manifest V3) designed for frictionless note-taking, web highlights capture, and personal knowledge management directly inside your browser.

---

## ✨ Features

- **⚡ Fast Popup Composer**: Write thoughts with zero friction. Includes auto-saving drafts so you never lose in-progress text.
- **🌐 1-Click Web Highlights (Context Menu)**:
  - Highlight any text on any webpage -> Right-click -> **"📌 Add selection to NoteCraft"**.
  - Right-click anywhere -> **"🌐 Save page to NoteCraft"** to bookmark articles with automatic title, URL, and favicon tracking.
- **☑️ Interactive Markdown Checklists**: Checkboxes (`- [ ] `) inside note previews are directly clickable and toggle saved status in real-time.
- **🎨 Color Themes & Categories**: 7 modern accent palettes (Indigo, Slate, Emerald, Amber, Rose, Cyan, Purple) + dynamic tags (`#Work`, `#Research`, `#Ideas`).
- **🔍 Instant Live Search & Filter**: Filter by keyword, `#tags`, `📌 Pinned`, or `🌐 Web Clips`.
- **📊 Full Dashboard View**: Expand from the 440px popup to a full-screen dashboard tab featuring:
  - Grid & List view layouts
  - Library statistics (Total notes, Pinned count, Web clips, Word counts)
  - Full-size modal note editor
- **💾 Backup & Sync**:
  - Export all notes as **JSON Backup**
  - Export all notes as clean **Markdown (`.md`)** for Obsidian, Notion, or Logseq
  - Import JSON backup files with validation
- **🌓 Dark & Light Modes**: Curated glassmorphic dark theme and clean light theme.
- **⌨️ Keyboard Shortcuts**:
  - `Ctrl + Enter` (or `Cmd + Enter`): Save current note
  - `Alt + Shift + N`: Open popup from anywhere in Chrome
  - `Alt + Shift + C`: Quick capture current webpage
  - `/`: Quick focus search bar

---

## 🚀 How to Install and Load into Google Chrome

Follow these 4 simple steps to install the extension in developer mode:

1. Open Google Chrome and navigate to:
   ```
   chrome://extensions
   ```
2. In the top-right corner, toggle **Developer mode** to **ON**.
3. Click the **Load unpacked** button in the top-left corner.
4. Select this directory:
   ```
   C:\Users\alok2\Desktop\Project\notes extension
   ```

NoteCraft is now installed! Pin it to your Chrome toolbar by clicking the puzzle icon 🧩 in Chrome and clicking the pin icon next to **NoteCraft**.

---

## 📁 Project Structure

```
notes extension/
├── manifest.json              # Chrome Manifest V3 configuration
├── background.js              # Service worker (Context menus, badge counter, shortcuts)
├── icons/                     # Sharp PNG icons (16px, 32px, 48px, 128px)
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
├── popup/                     # Main extension popup interface
│   ├── popup.html             # Popup DOM structure
│   ├── popup.css              # Glassmorphic dark & light stylesheet
│   └── popup.js               # Popup controller, markdown rendering & events
├── dashboard/                 # Full-screen library manager (options page)
│   ├── dashboard.html         # Dashboard DOM structure
│   ├── dashboard.css          # Responsive grid/list styling & modals
│   └── dashboard.js           # Library stats, filter engine, import/export
├── shared/                    # Shared core modules
│   ├── storage.js             # chrome.storage.local wrapper, CRUD, JSON/MD export
│   └── utils.js               # Safe HTML escaping (XSS prevention), markdown parser
├── generate-icons.js          # Pure Node.js script that generated extension icons
└── README.md                  # Project documentation & instructions
```

---

## 🔒 Security & Performance

- **Zero External Dependencies**: Fast load times with zero third-party tracking scripts.
- **XSS Prevention (OWASP Compliant)**: All web clips and user inputs are strictly escaped and sanitized before rendering in DOM.
- **Offline First**: All data is securely stored in `chrome.storage.local`.
