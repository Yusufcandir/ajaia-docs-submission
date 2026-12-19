import { useEffect, useState } from 'react';
import { api } from './api.js';

const fmt = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' });

export default function HistoryDialog({ docId, canRestore, onClose, onRestored }) {
  const [versions, setVersions] = useState(null);
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api(`/documents/${docId}/versions`).then(setVersions).catch((e) => setError(e.message)); }, [docId]);

  const pick = async (v) => {
    setSelected(v.id); setPreview(null); setError('');
    try { setPreview(await api(`/documents/${docId}/versions/${v.id}`)); } catch (e) { setError(e.message); }
  };
  const restore = async () => {
    if (!confirm('Restore this version? The current content is saved to history first, so you can undo this.')) return;
    setBusy(true);
    try { onRestored(await api(`/documents/${docId}/versions/${selected}/restore`, { method: 'POST' })); }
    catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog wide" role="dialog" aria-label="Version history" onClick={(e) => e.stopPropagation()}>
        <h3>Version history</h3>
        {error && <div className="error" role="alert">{error}</div>}
        {!versions ? <p className="muted">Loading…</p> : versions.length === 0 ? (
          <p className="muted">No earlier versions yet. A snapshot is saved automatically when you edit (at most every 5 minutes) and before any restore.</p>
        ) : (
          <div className="history">
            <ul className="versions">
              {versions.map((v) => (
                <li key={v.id}>
                  <button className={`version ${selected === v.id ? 'on' : ''}`} onClick={() => pick(v)}>
                    <strong>{fmt(v.created_at)}</strong><small className="muted">{v.title} · saved by {v.author}</small>
                  </button>
                </li>
              ))}
            </ul>
            <div className="preview">
              {!selected ? <p className="muted">Select a version to preview it.</p> : !preview ? <p className="muted">Loading…</p> : (
                <div className="ProseMirror" dangerouslySetInnerHTML={{ __html: preview.content }} />
              )}
            </div>
          </div>
        )}
        <div className="dialog-actions">
          {canRestore && <button className="btn primary" disabled={!preview || busy} onClick={restore}>Restore this version</button>}
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
