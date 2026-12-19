import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const fmt = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export default function DocList() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();

  const load = () => api('/documents').then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const create = async () => {
    try { const d = await api('/documents', { method: 'POST', body: {} }); location.hash = `#/doc/${d.id}`; }
    catch (e) { setError(e.message); }
  };

  const onFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError(''); setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const d = await api('/import', { method: 'POST', form });
      location.hash = `#/doc/${d.id}`;
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const remove = async (d) => {
    if (!confirm(`Delete "${d.title}"? This cannot be undone.`)) return;
    try { await api(`/documents/${d.id}`, { method: 'DELETE' }); load(); } catch (e) { setError(e.message); }
  };

  return (
    <main className="page">
      <div className="actions">
        <button className="btn primary" onClick={create}>+ New document</button>
        <button className="btn" onClick={() => fileRef.current.click()} disabled={busy}>{busy ? 'Importing…' : 'Import file'}</button>
        <input ref={fileRef} type="file" accept=".txt,.md,.docx" hidden onChange={onFile} data-testid="import-input" />
        <span className="muted hint">Import supports <code>.txt</code>, <code>.md</code> and <code>.docx</code> (max 2 MB). Each file becomes a new editable document.</span>
      </div>
      {error && <div className="error" role="alert">{error} <button className="link" onClick={() => setError('')}>dismiss</button></div>}
      {!data ? <p className="muted">Loading…</p> : (
        <>
          <Section title="My documents" empty="You haven't created any documents yet." docs={data.owned} render={(d) => (
            <>
              <span className="badge owner">Owned by you</span>
              <button className="link danger" onClick={() => remove(d)}>Delete</button>
            </>
          )} />
          <Section title="Shared with me" empty="Nothing has been shared with you yet." docs={data.shared} render={(d) => (
            <span className="badge shared">Shared by {d.owner_name} · {d.role === 'editor' ? 'can edit' : 'view only'}</span>
          )} />
        </>
      )}
    </main>
  );
}

function Section({ title, docs, empty, render }) {
  return (
    <section>
      <h2>{title}</h2>
      {docs.length === 0 ? <p className="muted">{empty}</p> : (
        <ul className="doclist">
          {docs.map((d) => (
            <li key={d.id} className="card doc-row">
              <a href={`#/doc/${d.id}`} className="doc-title">{d.title}</a>
              <span className="muted">Updated {fmt(d.updated_at)}</span>
              <span className="spacer" />
              {render(d)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
