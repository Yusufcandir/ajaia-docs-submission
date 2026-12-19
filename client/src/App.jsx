import { useEffect, useState } from 'react';
import { api, setToken, hasToken } from './api.js';
import Login from './Login.jsx';
import DocList from './DocList.jsx';
import Editor from './Editor.jsx';

const useHash = () => {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const f = () => setH(location.hash);
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
};

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!hasToken());
  const hash = useHash();

  useEffect(() => {
    if (!hasToken()) return;
    api('/me').then(setUser).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);

  const logout = () => { setToken(null); setUser(null); location.hash = ''; };

  if (!ready) return <div className="center muted">Loading…</div>;
  if (!user) return <Login onLogin={setUser} />;

  const m = hash.match(/^#\/doc\/(.+)$/);
  return (
    <>
      <header className="topbar">
        <a href="#/" className="brand">Ajaia Docs</a>
        <span className="spacer" />
        <span className="who" data-testid="current-user">{user.name} <small>({user.email})</small></span>
        <button className="btn" onClick={logout}>Switch user</button>
      </header>
      {m ? <Editor key={m[1]} id={m[1]} /> : <DocList />}
    </>
  );
}
