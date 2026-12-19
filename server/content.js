import sanitizeHtml from 'sanitize-html';
import { marked } from 'marked';
import mammoth from 'mammoth';
import TurndownService from 'turndown';

// Only the tags the editor can produce are allowed; everything else is stripped.
const ALLOWED = {
  allowedTags: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'hr'],
  allowedAttributes: {},
};
export const clean = (html) => sanitizeHtml(String(html ?? ''), ALLOWED);

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const SUPPORTED = ['.txt', '.md', '.docx'];

/** Convert an uploaded file buffer to sanitized editor HTML. Throws on unsupported/corrupt input. */
export async function fileToHtml(name, buffer) {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
  if (!SUPPORTED.includes(ext)) {
    const e = new Error(`Unsupported file type "${ext || name}". Supported: ${SUPPORTED.join(', ')}`);
    e.status = 400;
    throw e;
  }
  let html;
  if (ext === '.txt') {
    html = buffer.toString('utf8').split(/\r?\n\s*\r?\n/).map((p) => `<p>${escapeHtml(p).replace(/\r?\n/g, '<br>')}</p>`).join('');
  } else if (ext === '.md') {
    html = marked.parse(buffer.toString('utf8'), { async: false });
  } else {
    try {
      html = (await mammoth.convertToHtml({ buffer })).value;
    } catch {
      const e = new Error('Could not read this .docx file. Is it corrupt?');
      e.status = 400;
      throw e;
    }
  }
  return clean(html);
}

const turndown = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
turndown.addRule('underline', { filter: ['u'], replacement: (c) => `<u>${c}</u>` }); // Markdown has no underline; keep inline HTML
// Tiptap wraps list-item text in <p>; unwrap it so lists come out tight ("- a", "1. a") instead of loose/indented.
turndown.addRule('liParagraph', { filter: (n) => n.nodeName === 'P' && n.parentNode?.nodeName === 'LI', replacement: (c, n) => c + (n.nextSibling ? '\n' : '') });
turndown.addRule('tightListItem', {
  filter: 'li',
  replacement(content, node, options) {
    const body = content.replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n/g, '\n  ');
    const parent = node.parentNode;
    let prefix = `${options.bulletListMarker} `;
    if (parent.nodeName === 'OL') {
      const start = Number(parent.getAttribute('start')) || 1;
      prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
    }
    return prefix + body + (node.nextSibling ? '\n' : '');
  },
});
export const htmlToMarkdown = (html) => turndown.turndown(html || '');
