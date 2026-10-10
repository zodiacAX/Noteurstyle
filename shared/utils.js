/**
 * NoteCraft - Shared Utilities
 * Clean, safe string manipulation, date formatting, and markdown rendering.
 */

/**
 * Safely escape HTML to prevent XSS attacks (OWASP compliance)
 * @param {string} str 
 * @returns {string}
 */
export function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generate a unique ID for notes
 * @returns {string}
 */
export function generateId() {
  return 'nc_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8);
}

/**
 * Format timestamp into human-friendly relative or date string
 * @param {number} timestamp 
 * @returns {string}
 */
export function formatTimeAgo(timestamp) {
  if (!timestamp) return '';
  const now = Date.now();
  const diffSec = Math.floor((now - timestamp) / 1000);

  if (diffSec < 45) return 'Just now';
  if (diffSec < 90) return '1m ago';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 7200) return '1h ago';
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 172800) return 'Yesterday';

  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
  });
}

/**
 * Format full date for tooltips
 * @param {number} timestamp 
 * @returns {string}
 */
export function formatFullDate(timestamp) {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

/**
 * Extract domain name from URL
 * @param {string} url 
 * @returns {string}
 */
export function getDomain(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Render lightweight safe Markdown to HTML with interactive checkboxes
 * Sanitizes all input text first, then transforms allowed formatting.
 * @param {string} markdown 
 * @param {string} noteId 
 * @returns {string} HTML string
 */
export function renderSafeMarkdown(markdown, noteId = '') {
  if (!markdown) return '';

  const lines = markdown.split('\n');
  const renderedLines = [];
  let inCodeBlock = false;
  let codeBuffer = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];

    // Code blocks ```
    if (rawLine.trim().startsWith('```')) {
      if (inCodeBlock) {
        renderedLines.push(`<pre class="nc-code-block"><code>${codeBuffer.join('\n')}</code></pre>`);
        codeBuffer = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(escapeHtml(rawLine));
      continue;
    }

    // Escape current line for safe HTML representation
    let safeLine = escapeHtml(rawLine);

    // Interactive Checkboxes: - [ ] or - [x]
    const uncheckedMatch = safeLine.match(/^(\s*)-\s+\[\s\]\s+(.*)$/);
    const checkedMatch = safeLine.match(/^(\s*)-\s+\[[xX]\]\s+(.*)$/);

    if (uncheckedMatch) {
      const indent = uncheckedMatch[1];
      const text = formatInlineMarkdown(uncheckedMatch[2]);
      renderedLines.push(
        `<div class="nc-checklist-item" data-line-index="${i}" data-note-id="${escapeHtml(noteId)}" style="margin-left: ${indent.length * 8}px">` +
        `<span class="nc-check-box unchecked" role="checkbox" aria-checked="false" tabindex="0"></span>` +
        `<span class="nc-check-text">${text}</span>` +
        `</div>`
      );
      continue;
    } else if (checkedMatch) {
      const indent = checkedMatch[1];
      const text = formatInlineMarkdown(checkedMatch[2]);
      renderedLines.push(
        `<div class="nc-checklist-item is-checked" data-line-index="${i}" data-note-id="${escapeHtml(noteId)}" style="margin-left: ${indent.length * 8}px">` +
        `<span class="nc-check-box checked" role="checkbox" aria-checked="true" tabindex="0">✓</span>` +
        `<span class="nc-check-text strike">${text}</span>` +
        `</div>`
      );
      continue;
    }

    // Bullet lists: - or *
    const bulletMatch = safeLine.match(/^(\s*)[-*]\s+(.*)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1];
      const text = formatInlineMarkdown(bulletMatch[2]);
      renderedLines.push(
        `<div class="nc-bullet-item" style="margin-left: ${indent.length * 8}px">` +
        `<span class="nc-bullet-dot">•</span>` +
        `<span>${text}</span>` +
        `</div>`
      );
      continue;
    }

    // Blockquote: > text
    const quoteMatch = safeLine.match(/^>\s*(.*)$/);
    if (quoteMatch) {
      const text = formatInlineMarkdown(quoteMatch[1]);
      renderedLines.push(`<blockquote class="nc-blockquote">${text}</blockquote>`);
      continue;
    }

    // Headers: # ## ###
    const h3Match = safeLine.match(/^###\s+(.*)$/);
    if (h3Match) {
      renderedLines.push(`<h4 class="nc-h3">${formatInlineMarkdown(h3Match[1])}</h4>`);
      continue;
    }
    const h2Match = safeLine.match(/^##\s+(.*)$/);
    if (h2Match) {
      renderedLines.push(`<h3 class="nc-h2">${formatInlineMarkdown(h2Match[1])}</h3>`);
      continue;
    }
    const h1Match = safeLine.match(/^#\s+(.*)$/);
    if (h1Match) {
      renderedLines.push(`<h2 class="nc-h1">${formatInlineMarkdown(h1Match[1])}</h2>`);
      continue;
    }

    // Empty lines
    if (safeLine.trim() === '') {
      renderedLines.push('<div class="nc-empty-line"></div>');
      continue;
    }

    // Normal paragraph
    renderedLines.push(`<p class="nc-p">${formatInlineMarkdown(safeLine)}</p>`);
  }

  // Handle unclosed code block if any
  if (inCodeBlock && codeBuffer.length > 0) {
    renderedLines.push(`<pre class="nc-code-block"><code>${codeBuffer.join('\n')}</code></pre>`);
  }

  return renderedLines.join('');
}

/**
 * Format inline bold, italic, code, and links
 * @param {string} safeText Escaped HTML string
 * @returns {string}
 */
function formatInlineMarkdown(safeText) {
  return safeText
    // Inline code: `code`
    .replace(/`([^`]+)`/g, '<code class="nc-inline-code">$1</code>')
    // Bold: **text** or __text__
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    // Italic: *text* or _text_
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/_([^_]+)_/g, '<em>$1</em>')
    // Markdown link: [text](https://...)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="nc-link">$1</a>')
    // Plain URL autolink: https://...
    .replace(/(^|[^"])((?:https?:\/\/)[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer" class="nc-link">$2</a>');
}

/**
 * Word and character count calculation
 * @param {string} text 
 * @returns {{ words: number, chars: number }}
 */
export function getStats(text) {
  if (!text) return { words: 0, chars: 0 };
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = text.length;
  return { words, chars };
}
