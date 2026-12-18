import { Monitor } from './modules/Safety';
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  MapPin,
  X,
  Users,
  LogOut,
  User,
  ScrollText,
  LayoutGrid,
} from 'lucide-react';
import { api, Context, Form, Input, useApp } from './ui';
import { Areas, Users as Accounts, Profile, Activity } from './Access';
import './theme.css';
const modules = Object.values(import.meta.glob('./modules/*.jsx', { eager: true })).flatMap(
  (m) => m.pages,
);
function Sky() {
  const canvas = useRef(null);
  useEffect(() => {
    const el = canvas.current,
      ctx = el.getContext('2d'),
      still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w,
      h,
      points,
      f,
      x,
      y,
      X,
      Y,
      last = 0;
    function resize() {
      w = innerWidth;
      h = innerHeight;
      let d = Math.min(devicePixelRatio, 2);
      el.width = w * d;
      el.height = h * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      X = x = w * 0.53;
      Y = y = h * 0.62;
      points = Array.from({ length: (w * h) / 5400 }, () => [
        Math.random() * w,
        Math.random() * h,
        Math.random() ** 3,
        Math.random() * 7,
      ]);
      paint(0);
    }
    function paint(t) {
      ctx.clearRect(0, 0, w, h);
      x += (X - x) * 0.12;
      y += (Y - y) * 0.12;
      ctx.save();
      for (let [a, b, r, s] of points) {
        ctx.fillStyle = 'rgba(255,255,255,' + (0.45 + 0.4 * Math.sin(s + t * 0.00085)) + ')';
        ctx.beginPath();
        ctx.arc(a, (b + h - ((t * 0.004 * (1 + r)) % h)) % h, 0.45 + r * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 225);
      glow.addColorStop(0, 'rgba(129,96,250,.18)');
      glow.addColorStop(1, 'rgba(70,45,196,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      let size = 46;
      ctx.lineWidth = 0.65;
      for (let i = Math.floor((x - 255) / size); i < (x + 255) / size; i++)
        for (let j = Math.floor((y - 255) / size); j < (y + 255) / size; j++) {
          let a = i * size,
            b = j * size,
            k = Math.max(0, 1 - Math.hypot(a + 23 - x, b + 23 - y) / 240);
          ctx.strokeStyle = 'rgba(185,176,253,' + k * 0.38 + ')';
          ctx.strokeRect(a + 0.5, b + 0.5, size, size);
          if (k > 0.82) {
            ctx.fillStyle = 'rgba(150,127,245,' + (k - 0.82) * 0.54 + ')';
            ctx.fillRect(a, b, size, size);
          }
        }
    }
    function loop(t) {
      if (t - last > 26) {
        paint(t);
        last = t;
      }
      f = requestAnimationFrame(loop);
    }
    function move(e) {
      X = e.clientX;
      Y = e.clientY;
    }
    resize();
    if (!still) f = requestAnimationFrame(loop);
    addEventListener('resize', resize);
    addEventListener('pointermove', move);
    return () => {
      cancelAnimationFrame(f);
      removeEventListener('resize', resize);
      removeEventListener('pointermove', move);
    };
  }, []);
  return <canvas ref={canvas} aria-hidden className="sky" />;
}
function Logo({ go }) {
  const clicks = useRef([]);
  return (
    <button
      className="logo"
      aria-label="Zenclods"
      onClick={() => {
        let t = Date.now();
        clicks.current = [...clicks.current.filter((n) => t - n < 2500), t];
        if (clicks.current.length >= 5) {
          go('admin');
          clicks.current = [];
        } else go('');
      }}
    >
      <img src="/zenclods.webp" alt="Zenclods" />
    </button>
  );
}
function Welcome() {
  const { reload, act, notify } = useApp();
  const [token] = useState(() => location.hash.slice(7)),
    [mode, open] = useState(location.hash.startsWith('#reset=') ? 'reset' : '');
  const titles = {
    login: 'Welcome back',
    admin: 'Administrator sign in',
    register: 'Create your account',
    forgot: 'Get a reset link',
    reset: 'Choose a new password',
    about: 'How it works',
  };
  const login = ['login', 'admin'].includes(mode);
  useEffect(() => {
    function key(e) {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        open('admin');
      }
      if (e.key === 'Escape') open('');
    }
    if (location.search.includes('auth=failed')) notify('Social login could not finish. Try again.');
    history.replaceState(null, '', '/');
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    <main className="landing">
      <Sky />
      <header>
        <Logo go={open} />
        <button onClick={() => open('login')}>
          Sign in <ArrowUpRight />
        </button>
      </header>
      <div className="hero">
        <div className="pill">
          <span /> Bangladesh · Citizen services
        </div>
        <h1>
          Speak up.
          <br />
          Stay protected.
        </h1>
        <p>
          Report an incident, file a consumer complaint
          <br className="wide" /> and follow your case in one place.
        </p>
        <div className="actions">
          <button className="primary" onClick={() => open('register')}>
            Get started <ArrowRight />
          </button>
          <button onClick={() => open('about')}>How it works</button>
        </div>
      </div>
      <footer>
        <span>ZENCLODS &nbsp; / &nbsp; BD</span>
        <span>Citizen portal</span>
      </footer>
      {mode && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open('');
          }}
        >
          <section role="dialog" aria-modal="true" className="box">
            <button className="close" aria-label="Close" onClick={() => open('')}>
              <X />
            </button>
            <ShieldCheck className="accent" />
            <h2>{titles[mode]}</h2>
            {mode === 'about' ? (
              <>
                <p>
                  Create a citizen account. Submit the details of your incident or consumer issue, then
                  keep your tracking ID for updates.
                </p>
                <p>
                  Officers work within their assigned jurisdiction. This project is independent of
                  government emergency services.
                </p>
                <button className="primary" onClick={() => open('register')}>
                  Get started <ArrowRight />
                </button>
              </>
            ) : (
              <>
                <Form
                  key={mode}
                  submit={
                    login
                      ? 'Sign in'
                      : mode === 'register'
                        ? 'Create account'
                        : mode === 'forgot'
                          ? 'Send link'
                          : 'Reset password'
                  }
                  save={async (b) => {
                    if (mode === 'forgot') {
                      await api('auth/forgot', b);
                      open('login');
                      return 'If registered, check your inbox.';
                    }
                    if (mode === 'reset') {
                      await api('auth/reset', { ...b, token });
                      open('login');
                      return 'Password updated.';
                    }
                    await api(login ? 'auth/login' : 'auth/register', { ...b, admin: mode === 'admin' });
                    await reload();
                  }}
                >
                  {mode === 'register' && <Input name="name" label="Full name" maxLength={100} />}
                  {login ? (
                    <Input name="identifier" label="Email or NID" autoComplete="username" />
                  ) : (
                    mode !== 'reset' && <Input name="email" label="Email" type="email" />
                  )}
                  {mode === 'register' && (
                    <Input
                      name="nid"
                      label="National ID"
                      inputMode="numeric"
                      pattern="[0-9]{10}|[0-9]{13}|[0-9]{17}"
                    >
                      <small>Only a fingerprint and last four digits are retained.</small>
                    </Input>
                  )}
                  {mode !== 'forgot' && (
                    <Input
                      name="password"
                      label="Password"
                      type="password"
                      autoComplete={login ? 'current-password' : 'new-password'}
                      minLength={10}
                      placeholder="10+ characters"
                    />
                  )}
                </Form>
                {login && (
                  <button className="link" onClick={() => open('forgot')}>
                    Forgot password?
                  </button>
                )}
                {['login', 'register'].includes(mode) && (
                  <>
                    <hr />
                    <div className="providers">
                      {['Google', 'Facebook', 'X'].map((p) => (
                        <button
                          key={p}
                          onClick={() =>
                            act(async () => {
                              location.assign((await api('auth/social/' + p.toLowerCase())).url);
                            })
                          }
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <button className="link" onClick={() => open(login ? 'register' : 'login')}>
                  {login ? 'Create a citizen account' : 'Back to sign in'}
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
function Desk() {
  const { me, areas, act, logout, go, page } = useApp();
  const links = [
    ['Home', LayoutGrid, Home],
    ...modules.filter((m) => m[3].includes(me.user_role)),
    ...(me.user_role === 'ADMIN'
      ? [
          ['Jurisdictions', MapPin, Areas],
          ['Accounts', Users, Accounts],
          ['Audit log', ScrollText, Activity],
        ]
      : []),
    ['Profile', User, Profile],
  ];
  const [label, Icon, View] = links.find((l) => l[0] === page) || links[0];
  function Home() {
    return (
      <>
        <div className="hello">
          <small>ZENCLODS / {me.user_role}</small>
          <h1>Welcome, {me.name.split(' ')[0]}.</h1>
          <p>
            {areas.stations.find((s) => s.id === me.station_id)?.name ||
              areas.districts.find((s) => s.id === me.district_id)?.name ||
              'Bangladesh'}{' '}
            · Choose a service to continue.
          </p>
        </div>
        <div className="tiles">
          {links.slice(1).map(([name, I]) => (
            <button key={name} onClick={() => go(name)}>
              <I />
              <span>{name}</span>
              <ArrowUpRight />
            </button>
          ))}
        </div>
      </>
    );
  }
  return (
    <main className={label === 'Zencolds Prime' ? 'desk prime-desk' : 'desk'}>
      <aside>
        <Logo go={() => go('Home')} />
        <nav>
          {links.map(([name, I]) => (
            <button key={name} onClick={() => go(name)} className={label === name ? 'selected' : ''}>
              <I />
              {name}
            </button>
          ))}
        </nav>
        <button
          aria-label="Sign out"
          onClick={() =>
            act(async () => {
              await api('logout', {});
              logout();
            })
          }
        >
          <LogOut />
          Sign out
        </button>
      </aside>
      <div className="work">
        <header>
          <b>
            <Icon />
            {label}
          </b>
          <span>
            <Monitor />
            {me.name} <em>{me.user_role}</em>
          </span>
        </header>
        <div className="content">
          <View key={label} />
        </div>
      </div>
    </main>
  );
}
function App() {
  const [me, set] = useState(),
    [areas, assign] = useState({ districts: [], stations: [] }),
    [version, bump] = useState(0),
    [msg, notify] = useState(''),
    [page, go] = useState('Home');
  const prime = useRef({});
  const logout = () => {
    prime.current = {};
    set(null);
    go('Home');
    assign({ districts: [], stations: [] });
  };
  const reload = async () => {
    const user = await api('me');
    if (user.id !== prime.current.owner) prime.current = { owner: user.id };
    set(user);
  };
  useEffect(() => {
    reload().catch(() => set(null));
    addEventListener('signed-out', logout);
    return () => removeEventListener('signed-out', logout);
  }, []);
  useEffect(() => {
    if (me)
      api('areas')
        .then(assign)
        .catch((e) => notify(e.message));
  }, [me, version]);
  useEffect(() => {
    if (msg) {
      let id = setTimeout(() => notify(''), 5200);
      return () => clearTimeout(id);
    }
  }, [msg]);
  const refresh = () => bump((n) => n + 1);
  const act = async (fn, ok) => {
    try {
      await fn();
      refresh();
      if (ok) notify(ok);
    } catch (e) {
      notify(e.message);
    }
  };
  return (
    <Context.Provider value={{ me, prime: prime.current, version, refresh, areas, reload, logout, act, notify, go, page }}>
      {me === undefined ? null : me ? <Desk /> : <Welcome />}
      {msg && (
        <button role="alert" className="toast" onClick={() => notify('')}>
          {msg}
          <X />
        </button>
      )}
    </Context.Provider>
  );
}
createRoot(document.getElementById('root')).render(<App />);
