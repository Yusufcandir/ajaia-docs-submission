import { useEffect, useRef, useState, useCallback } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import { api } from './api.js';
import ShareDialog from './ShareDialog.jsx';

export default function Editor({ id }) {
  const [doc, setDoc] = useState(null);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('saved'); // saved | dirty | saving | error
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const timer = useRef();
  const pending = useRef({});
  const lastHtml = useRef(null); // HTML as last loaded/queued; used to ignore no-op updates
  const canEdit = doc && doc.role !== 'viewer';

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const body = pending.current;
    if (!Object.keys(body).length) return;
    pending.current = {};
    setStatus('saving');
    try {
      await api(`/documents/${id}`, { method: 'PATCH', body });
      setError('');
      setStatus(Object.keys(pending.current).length ? 'dirty' : 'saved');
    } catch (e) {
      pending.current = { ...body, ...pending.current }; // keep unsaved changes for retry
      setStatus('error'); setError(e.message);
    }
  }, [id]);

  const queue = useCallback((patch) => {
    pending.current = { ...pending.current, ...patch };
    setStatus('dirty');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }, [flush]);

  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } }), Underline],
    content: '',
    editable: false,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      if (html === lastHtml.current) return;
      lastHtml.current = html;
      queue({ content: html });
    },
  });

  useEffect(() => {
    api(`/documents/${id}`).then((d) => {
      setDoc(d); setTitle(d.title);
    }).catch((e) => setError(e.status === 404 ? 'This document does not exist or you do not have access.' : e.message));
  }, [id]);

  useEffect(() => {
    if (!editor || !doc) return;
    editor.commands.setContent(doc.content, { emitUpdate: false });
    lastHtml.current = editor.getHTML();
    editor.setEditable(doc.role !== 'viewer');
  }, [editor, doc]);

  // Save on tab close / navigation away.
  useEffect(() => {
    const warn = (e) => { if (Object.keys(pending.current).length) { flush(); e.preventDefault(); } };
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); flush(); };
  }, [flush]);

  const commitTitle = () => {
    const t = title.trim();
    if (!t) { setTitle(doc.title); return; }
    if (t !== doc.title) { setDoc({ ...doc, title: t }); queue({ title: t }); }
  };

  if (!doc) return <main className="page">{error ? <div className="error" role="alert">{error} <a href="#/">Back to documents</a></div> : <p className="muted">Loading…</p>}</main>;

  const label = { saved: 'All changes saved', dirty: 'Unsaved changes…', saving: 'Saving…', error: 'Save failed — will retry on next edit' }[status];

  return (
    <main className="page editor-page">
      <div className="doc-head">
        <a href="#/" className="link">← All documents</a>
        <input
          className="title-input" value={title} disabled={!canEdit} aria-label="Document title" maxLength={200}
          onChange={(e) => setTitle(e.target.value)} onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span className={`save-status ${status}`} data-testid="save-status">{canEdit ? label : 'View only'}</span>
        {doc.role === 'owner'
          ? <button className="btn primary" onClick={() => setSharing(true)}>Share</button>
          : <span className="badge shared">Shared by {doc.owner.name} · {doc.role === 'editor' ? 'can edit' : 'view only'}</span>}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {canEdit && <Toolbar editor={editor} />}
      {!canEdit && <div className="notice">You have view-only access to this document.</div>}
      <EditorContent editor={editor} className="paper" data-testid="editor" />
      {sharing && <ShareDialog docId={id} onClose={() => setSharing(false)} />}
    </main>
  );
}

function Toolbar({ editor }) {
  if (!editor) return null;
  const B = ({ label, title, active, run, disabled }) => (
    <button type="button" title={title} aria-label={title} aria-pressed={!!active} disabled={disabled}
      className={`tb ${active ? 'on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={run}>{label}</button>
  );
  const c = () => editor.chain().focus();
  const block = editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p';
  const setBlock = (v) => (v === 'p' ? c().setParagraph().run() : c().setHeading({ level: +v[1] }).run());
  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <select value={block} onChange={(e) => setBlock(e.target.value)} aria-label="Text style">
        <option value="p">Normal text</option><option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option><option value="h3">Heading 3</option>
      </select>
      <span className="sep" />
      <B label={<b>B</b>} title="Bold (Ctrl+B)" active={editor.isActive('bold')} run={() => c().toggleBold().run()} />
      <B label={<i>I</i>} title="Italic (Ctrl+I)" active={editor.isActive('italic')} run={() => c().toggleItalic().run()} />
      <B label={<u>U</u>} title="Underline (Ctrl+U)" active={editor.isActive('underline')} run={() => c().toggleUnderline().run()} />
      <span className="sep" />
      <B label="• List" title="Bulleted list" active={editor.isActive('bulletList')} run={() => c().toggleBulletList().run()} />
      <B label="1. List" title="Numbered list" active={editor.isActive('orderedList')} run={() => c().toggleOrderedList().run()} />
      <span className="sep" />
      <B label="↶" title="Undo" run={() => c().undo().run()} disabled={!editor.can().undo()} />
      <B label="↷" title="Redo" run={() => c().redo().run()} disabled={!editor.can().redo()} />
    </div>
  );
}
