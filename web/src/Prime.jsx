import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  FilePenLine,
  Laptop,
  LocateFixed,
  MessageSquarePlus,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Wallet,
  X,
} from 'lucide-react';
import { api, useApp } from './ui';
import './prime.css';

const shortcuts = [
  [LocateFixed, 'Track a case', 'Show my recent reports', 'mint'],
  [Wallet, 'Report a lost item', 'I lost something', 'purple'],
  [ReceiptText, 'Check a price', 'I was overcharged', 'gold'],
];
const labels = { tools: 'Built-in help', local: 'Local AI', cloud: 'Cloud AI' };
const pages = { GD: 'Crime & GD', CR: 'Crime & GD', SOS: 'SOS', DN: 'Complaints' };

// A lightweight interference pattern. Draw once, animate the whole mark with CSS.
function Orb() {
  const ref = useRef();
  useEffect(() => {
    const ctx = ref.current.getContext('2d');
    ctx.clearRect(0, 0, 440, 440);
    ctx.save();
    ctx.translate(220, 220);
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 3; j++) {
      const g = ctx.createLinearGradient(-160, -120, 140, 150);
      const palette = [
        ['#9581ff', '#6451ff', '#fa95ef'],
        ['#86e9ff', '#ac6aff', '#917aff'],
        ['#a675ff', '#ff8bcc', '#636bff'],
      ][j];
      palette.forEach((v, i) => g.addColorStop(i / 2, v));
      ctx.strokeStyle = g;
      for (let i = 0; i < 86; i++) {
        const k = i / 85;
        ctx.beginPath();
        for (let p = 0; p <= 300; p++) {
          const u = (p / 300) * Math.PI * 2;
          const a = u + j * 2.1 + k * 0.75;
          const r =
            138 +
            33 * Math.sin(3 * u + 1.5 * k) +
            25 * Math.cos(2 * u - k + j) +
            15 * Math.cos(4 * u - 3 * k);
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r * (0.42 + 0.5 * k) + 32 * Math.cos(2 * u + j) - 8;
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.12 + 0.22 * Math.pow(Math.cos(k * Math.PI), 8);
        ctx.stroke();
      }
      ctx.rotate(-0.86);
    }
    ctx.restore();
  }, []);
  return (
    <div className="zp-orb" aria-hidden="true">
      <canvas width="440" height="440" ref={ref} />
    </div>
  );
}

function ModePicker({ mode, caps, choose, check, loading }) {
  const [open, setOpen] = useState(false);
  const el = useRef();
  useEffect(() => {
    if (!open) return;
    function outside(e) {
      if (!el.current?.contains(e.target) || e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', outside);
    };
  }, [open]);
  function option(key, Icon, title, detail, enabled = true) {
    return (
      <button
        type="button"
        className="zp-option"
        disabled={!enabled}
        onClick={() => {
          choose(key);
          setOpen(false);
        }}
        aria-pressed={mode === key}
      >
        <Icon />
        <span>
          <b>{title}</b>
          <small>{detail}</small>
        </span>
        {mode === key && <Check />}
      </button>
    );
  }
  const Icon = mode === 'local' ? Laptop : mode === 'cloud' ? Cloud : Sparkles;
  return (
    <div className="zp-modes" ref={el}>
      <button
        type="button"
        className="zp-mode"
        aria-expanded={open}
        aria-label="Chat mode"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon />
        {loading ? 'Checking…' : labels[mode]}
        <ChevronDown />
      </button>
      {open && (
        <div className="zp-pop">
          <div className="zp-line">
            <b>Chat mode</b>
            <button
              type="button"
              className="zp-icon"
              aria-label="Close modes"
              onClick={() => setOpen(false)}
            >
              <X />
            </button>
          </div>
          {option(
            'tools',
            ShieldCheck,
            'Built-in help',
            'Case records, report drafts and prices. No AI model.',
          )}
          {option(
            'local',
            Laptop,
            'Local AI',
            caps.local
              ? caps.localModel + ' on the Zenclods server.'
              : caps.localModel
                ? 'Start Ollama on the server and run ollama pull ' + caps.localModel + '.'
                : 'Unavailable on this server.',
            caps.local === true,
          )}
          {caps.cloud &&
            option(
              'cloud',
              Cloud,
              'Use cloud AI',
              'Send general questions and up to four recent cloud exchanges to ' +
                caps.provider +
                '. Leave out private details.',
            )}
          <button className="zp-recheck" type="button" disabled={loading} onClick={check}>
            <RefreshCw />
            Check connection
          </button>
        </div>
      )}
    </div>
  );
}

function RichText({ text }) {
  // No model-produced HTML, markdown links, or executable actions.
  return (
    <div className="zp-text">
      {text
        .split(/(\*\*[^*\n]+\*\*)/g)
        .map((s, i) => (i % 2 ? <strong key={i}>{s.slice(2, -2)}</strong> : s))}
    </div>
  );
}
function Answer({ turn, ask, busy }) {
  const { prime, go, notify } = useApp();
  const { reply, intent, records, draft, source, notice } = turn;
  const [copied, setCopied] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(reply);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Select the text to copy this reply.');
    }
  }
  const hasDraft = draft?.description && ['consumer', 'crime'].includes(intent);
  return (
    <div className="zp-answer">
      <div className="zp-avatar">
        <Sparkles />
      </div>
      <div className="zp-body">
        <div className="zp-byline">
          <strong>Zencolds Prime</strong>
          {source !== 'tools' && <span>{labels[source]}</span>}
          <button
            className="zp-icon"
            aria-label={copied ? 'Copied' : 'Copy reply'}
            title="Copy reply"
            onClick={copy}
          >
            {copied ? <Check /> : <Copy />}
          </button>
        </div>
        {records?.length === 1 ? (
          <div className="zp-text">Here’s the latest status from your account.</div>
        ) : (
          <RichText text={reply} />
        )}
        {records?.map((r) => (
          <button
            className="zp-case"
            key={r.ref}
            onClick={() => {
              prime.focus = r.ref;
              go(pages[r.kind]);
            }}
          >
            <div>
              <strong>{r.title}</strong>
              <small>{r.ref}</small>
            </div>
            <span>{r.phase.replaceAll('_', ' ')}</span>
            <ChevronRight />
          </button>
        ))}
        {hasDraft && (
          <div className="zp-draft">
            <FilePenLine />
            <div>
              <strong>
                {intent === 'consumer'
                  ? 'Consumer complaint'
                  : draft.kind === 'GD'
                    ? 'General diary'
                    : 'Crime report'}
              </strong>
              <small>
                {intent === 'consumer'
                  ? 'Paid ৳' + draft.paid + ' · MRP ৳' + draft.mrp
                  : draft.category || 'Check the incident details'}
              </small>
            </div>
            <button
              onClick={() => {
                prime.draft = draft;
                go(intent === 'consumer' ? 'Complaints' : 'Crime & GD');
              }}
            >
              Review draft <ArrowUpRight />
            </button>
          </div>
        )}
        {intent === 'safety' && (
          <button className="zp-secondary" onClick={() => go('SOS')}>
            Open SOS <ArrowUpRight />
          </button>
        )}
        {intent === 'greeting' && (
          <div className="zp-chips">
            {shortcuts.map(([I, title, q]) => (
              <button key={q} disabled={busy} onClick={() => ask(q)}>
                <I />
                {title}
              </button>
            ))}
          </div>
        )}
        {notice && <small className="zp-notice">{notice}</small>}
      </div>
    </div>
  );
}

export default function Prime() {
  const { prime } = useApp();
  const [turns, setTurns] = useState(prime.turns || []);
  const [text, setText] = useState(prime.text || '');
  const [pending, setPending] = useState('');
  const [error, setError] = useState(null);
  const [caps, setCaps] = useState({});
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState(prime.mode || 'tools');
  const thread = useRef(),
    input = useRef(),
    request = useRef(),
    probe = useRef(0);
  const active = Boolean(turns.length || pending || error);
  function choose(key) {
    prime.mode = key;
    setMode(key);
  }
  async function check() {
    const id = ++probe.current;
    setLoading(true);
    try {
      const status = await api('assistant/capabilities');
      if (id !== probe.current) return;
      setCaps(status);
      const preferred = prime.mode || (status.local ? 'local' : 'tools');
      if (preferred !== 'tools' && !status[preferred]) setMode('tools');
      else setMode(preferred);
    } catch {
      if (id === probe.current) {
        setCaps({});
        setMode('tools');
      }
    } finally {
      if (id === probe.current) setLoading(false);
    }
  }
  useEffect(() => {
    check();
    return () => {
      probe.current++;
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    prime.turns = turns;
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [turns, pending, error]);
  useEffect(() => {
    if (!active || !thread.current) return;
    const feed = thread.current;
    let atEnd = true;
    function remember() {
      atEnd = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 36;
    }
    const resize = new ResizeObserver(() => {
      if (atEnd) feed.scrollTop = feed.scrollHeight;
    });
    resize.observe(feed);
    feed.addEventListener('scroll', remember);
    return () => {
      resize.disconnect();
      feed.removeEventListener('scroll', remember);
    };
  }, [active]);
  useEffect(() => {
    prime.text = text;
    const box = input.current;
    box.style.height = 'auto';
    box.style.height = Math.min(box.scrollHeight, 136) + 'px';
  }, [text, active]);
  function stop() {
    request.current?.abort();
    request.current = null;
    if (pending) setText(pending);
    setPending('');
  }
  function clear() {
    stop();
    setTurns([]);
    setText('');
    setError(null);
    if (mode === 'cloud') choose(caps.local ? 'local' : 'tools');
    input.current?.focus();
  }
  async function ask(value) {
    const q = value.trim();
    if (!q || request.current || loading) return;
    const controller = new AbortController();
    request.current = controller;
    setText('');
    setPending(q);
    setError(null);
    const last = turns.at(-1);
    const context = last?.source === 'tools' ? { intent: last.intent, draft: last.draft } : null;
    const history =
      mode === 'tools'
        ? []
        : turns
            .filter((t) => t.source === mode && t.intent === 'chat')
            .slice(-4)
            .map(({ q, reply, source }) => ({ q, reply, source }));
    try {
      const result = await api(
        'assistant',
        { message: q, mode, external: mode === 'cloud', history, context },
        'POST',
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setTurns((t) => [...t.slice(-39), { q, ...result }]);
        if (result.notice?.includes('offline')) check();
      }
    } catch (e) {
      if (!controller.signal.aborted) setError({ q, message: e.message });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending('');
        if (window.matchMedia('(pointer: fine)').matches) input.current?.focus();
      }
    }
  }
  return (
    <div className={'zp' + (active ? ' zp-active' : '')}>
      {active && (
        <div className="zp-tools">
          <button className="zp-secondary" onClick={clear}>
            <MessageSquarePlus />
            New chat
          </button>
        </div>
      )}
      {active ? (
        <div className="zp-thread" ref={thread} role="log" aria-label="Conversation" aria-live="polite">
          {turns.map((t, i) => (
            <div className="zp-turn" key={i}>
              <div className="zp-user">{t.q}</div>
              <Answer turn={t} ask={ask} busy={!!pending} />
            </div>
          ))}
          {pending && (
            <>
              <div className="zp-user">{pending}</div>
              <div className="zp-wait" role="status">
                <Sparkles />
                Thinking
                <span />
                <span />
                <span />
              </div>
            </>
          )}
          {error && (
            <>
              <div className="zp-user">{error.q}</div>
              <div className="zp-error" role="alert">
                {error.message}
                <button className="zp-secondary" onClick={() => ask(error.q)}>
                  <RefreshCw />
                  Retry
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="zp-welcome">
          <Orb />
          <h1>
            How can I <span>help you?</span>
          </h1>
          <div className="zp-sub">Ask about a report, a lost item or a price you paid.</div>
          <div className="zp-quick">
            {shortcuts.map(([I, title, q, tone]) => (
              <button key={q} className={'zp-' + tone} disabled={loading} onClick={() => ask(q)}>
                <span>
                  <I />
                </span>
                <ArrowUpRight />
                <b>{title}</b>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="zp-dock">
        <div className="zp-composer">
          <textarea
            ref={input}
            value={text}
            rows={1}
            aria-label="Message Zencolds Prime"
            placeholder={pending ? 'Waiting for a reply…' : 'Ask Zencolds Prime…'}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            disabled={!!pending}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(text);
              }
            }}
          />
          <div className="zp-line">
            <ModePicker {...{ mode, caps, choose, check, loading }} />
            <div className="zp-sendarea">
              {text.length >= 850 && <small>{text.length}/1000</small>}
              {pending ? (
                <button className="zp-send" aria-label="Stop reply" onClick={stop}>
                  <Square fill="currentColor" />
                </button>
              ) : (
                <button
                  className="zp-send"
                  aria-label="Send message"
                  onClick={() => ask(text)}
                  disabled={!text.trim() || loading}
                >
                  <ArrowUp />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="zp-foot">
          {mode === 'cloud'
            ? 'Cloud AI is on. Keep personal details out of your messages.'
            : mode === 'local'
              ? 'Local AI can make mistakes. Review drafts before submitting.'
              : 'Drafts stay private until you submit them.'}
        </div>
      </div>
    </div>
  );
}
