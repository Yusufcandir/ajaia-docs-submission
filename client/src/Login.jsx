import { useEffect, useState } from 'react';
import { api, setToken } from './api.js';

export default function Login({ onLogin }) {
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { api('/seed-users').then(setUsers).catch((e) => setError(e.message)); }, []);
  const go = async (email) => {
    try {
      const { token, user } = await api('/login', { method: 'POST', body: { email } });
      setToken(token);
      onLogin(user);
    } catch (e) { setError(e.message); }
  };
  return (
    <div className="login">
      <h1>Ajaia Docs</h1>
      <p className="muted">Demo sign-in: pick a seeded account. Log in as one user, share a document, then switch to another to see it arrive.</p>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="user-cards">
        {users.map((u) => (
          <button key={u.id} className="card user-card" onClick={() => go(u.email)}>
            <strong>{u.name}</strong>
            <span className="muted">{u.email}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
