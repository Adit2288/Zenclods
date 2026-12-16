import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Bot, MessageSquare, Send, X } from 'lucide-react';
import { api } from '../lib/api';
import type { PrefillPayload, SentinelPrimeMessage } from '../shared/types';

interface SentinelPrimeDrawerProps {
  onPrefill: (payload: PrefillPayload) => void;
}

const INITIAL_MESSAGE: SentinelPrimeMessage = {
  id: 'sp-welcome',
  role: 'assistant',
  text: 'Welcome to Sentinel Prime. Ask about filing a Bangladesh Police GD, DNCRP consumer rights (CRPA 2009), check a Case or Complaint ID (e.g., SX-CR-2026-0001), or describe an incident to auto-prefill your form.',
  timestamp: new Date().toISOString(),
};

const QUICK_PROMPTS = [
  'Check status of SX-CR-2026-0001',
  'A shop in Dhanmondi charged 210 BDT for 1L Fresh Soyabean oil instead of 168 MRP',
  'My phone was snatched near Gulshan-1 circle at 9 PM',
];

export function SentinelPrimeDrawer({ onPrefill }: SentinelPrimeDrawerProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<SentinelPrimeMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: SentinelPrimeMessage = {
      id: `sp-u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    window.setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 50);

    try {
      const res = await api.askSentinelPrime({
        message: trimmed,
        history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
      });
      const aiMsg: SentinelPrimeMessage = {
        id: `sp-a-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        timestamp: new Date().toISOString(),
        matchedRecord: res.matchedRecord,
        prefillAction: res.prefillAction,
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sp-err-${Date.now()}`,
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : 'Sentinel Prime encountered an error contacting Gemini API.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
      window.setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 60);
    }
  };

  return (
    <>
      {/* Floating Launcher Button */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.94 }}
        onClick={() => setOpen(true)}
        aria-label="Open Sentinel Prime AI Assistant"
        className="fixed right-3 bottom-16 z-40 flex h-10 items-center gap-2 rounded-full border border-[#333333] bg-[#0A0A0A]/95 px-3.5 text-xs font-semibold text-white backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.85)] transition-colors hover:border-white lg:right-6 lg:bottom-6 lg:h-11 lg:px-4"
      >
        <MessageSquare className="h-3.5 w-3.5" />
        <span>Sentinel Prime</span>
      </motion.button>

      {/* Monochrome Animated Chat Drawer */}
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50 flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Sentinel Prime AI Citizen Assistant"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#262626] bg-[#050505]"
            >
              <div className="flex items-center justify-between border-b border-[#1F1F1F] px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-black">
                    <Bot className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold text-white">Sentinel Prime</h2>
                    <p className="text-[11px] text-[#737373]">
                      Civic &amp; Legal Assistant · Live ID Lookup
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Sentinel Prime"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#262626] text-[#A3A3A3] hover:border-white hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-white text-black'
                          : 'border border-[#1F1F1F] bg-[#0D0D0D] text-[#E5E5E5]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.text}</p>

                      {m.matchedRecord && (
                        <div className="mt-3 rounded-xl border border-[#2A2A2A] bg-black p-3 text-[11px]">
                          <p className="font-mono font-semibold text-white">
                            {m.matchedRecord.id} · {m.matchedRecord.status}
                          </p>
                          <p className="mt-0.5 text-[#D4D4D4]">{m.matchedRecord.title}</p>
                          <p className="mt-1 text-[#8A8A8A]">
                            Officer: {m.matchedRecord.assignedOfficer}
                          </p>
                          {m.matchedRecord.latestUpdate && (
                            <p className="mt-1 border-t border-[#1F1F1F] pt-1 text-[#A3A3A3]">
                              Latest: {m.matchedRecord.latestUpdate}
                            </p>
                          )}
                        </div>
                      )}

                      {m.prefillAction && (
                        <button
                          type="button"
                          onClick={() => {
                            onPrefill(m.prefillAction!);
                            setOpen(false);
                          }}
                          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
                        >
                          Auto-Prefill{' '}
                          {m.prefillAction.target === 'CRIME'
                            ? 'Crime / GD Form'
                            : 'DNCRP Complaint Form'}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="max-w-[75%] rounded-2xl border border-[#1F1F1F] bg-[#0D0D0D] px-4 py-3 text-xs text-[#8A8A8A]">
                    Sentinel Prime is reviewing your request...
                  </div>
                )}
              </div>

              {/* Quick Suggestions */}
              {messages.length <= 2 && (
                <div className="flex flex-wrap gap-1.5 border-t border-[#1A1A1A] px-4 py-2.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="rounded-lg border border-[#262626] bg-black px-2.5 py-1.5 text-left text-[11px] text-[#A3A3A3] transition-colors hover:border-white hover:text-white"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage(input);
                }}
                className="flex items-center gap-2 border-t border-[#1F1F1F] p-4"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask legal guidance, Case ID, or describe incident..."
                  aria-label="Message Sentinel Prime"
                  className="min-w-0 flex-1 rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-xs text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message to Sentinel Prime"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-black hover:bg-[#E5E5E5] disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
