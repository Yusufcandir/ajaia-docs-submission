import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function ShareDialog({ docId, onClose }) {
  const [users, setUsers] = useState([]);
  const [shares, setShares] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('/users'), api(`/documents/${docId}/shares`)])
      .then(([u, s]) => { setUsers(u); setShares(s); })
      .catch((e) => setError(e.message));
  }, [docId]);

  const add = async (e) => {
    e.preventDefault(); setError('');
    try {
      setShares(await api(`/documents/${docId}/shares`, { method: 'POST', body: { email, role } }));
      setEmail('');
    } catch (err) { setError(err.message); }
  };
  const remove = async (uid) => {
    try { setShares(await api(`/documents/${docId}/shares/${uid}`, { method: 'DELETE' })); } catch (e) { setError(e.message); }
  };
  const changeRole = async (s, r) => {
    try { setShares(await api(`/documents/${docId}/shares`, { method: 'POST', body: { email: s.email, role: r } })); } catch (e) { setError(e.message); }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-label="Share document" onClick={(e) => e.stopPropagation()}>
        <h3>Share document</h3>
        <form onSubmit={add} className="share-form">
          <input list="people" type="email" required placeholder="Add person by email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
          <datalist id="people">{users.map((u) => <option key={u.id} value={u.email}>{u.name}</option>)}</datalist>
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Permission">
            <option value="editor">Can edit</option><option value="viewer">Can view</option>
          </select>
          <button className="btn primary">Share</button>
        </form>
        {error && <div className="error" role="alert">{error}</div>}
        <h4>People with access</h4>
        {shares.length === 0 ? <p className="muted">Only you (the owner) can access this document.</p> : (
          <ul className="shares">
            {shares.map((s) => (
              <li key={s.user_id}>
                <span><strong>{s.name}</strong> <small className="muted">{s.email}</small></span>
                <span className="spacer" />
                <select value={s.role} onChange={(e) => changeRole(s, e.target.value)} aria-label={`Permission for ${s.name}`}>
                  <option value="editor">Can edit</option><option value="viewer">Can view</option>
                </select>
                <button className="link danger" onClick={() => remove(s.user_id)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <div className="dialog-actions"><button className="btn" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}
