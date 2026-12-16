import React, { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

interface SentinelLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onSecretAdminTrigger?: () => void;
}

const ZENCLODS_LOGO_SRC = '/assets/aistudio/image_15a0d3fd.png';

/**
 * Zenclods Brand Mark.
 * Clicking or tapping 5 consecutive times within 2.5 seconds triggers the Hidden Admin Auth Modal.
 */
export function SentinelLogo({
  compact = false,
  size = 'md',
  onSecretAdminTrigger,
}: SentinelLogoProps) {
  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);

  const handleClick = () => {
    if (!onSecretAdminTrigger) return;
    const now = Date.now();
    if (now - lastTapRef.current > 2500) {
      tapCountRef.current = 1;
    } else {
      tapCountRef.current += 1;
    }
    lastTapRef.current = now;
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      onSecretAdminTrigger();
    }
  };

  const sizeClass =
    size === 'lg'
      ? 'h-8 sm:h-9 max-w-[196px]'
      : size === 'sm'
        ? 'h-5 max-w-[116px]'
        : 'h-6 max-w-[152px]';

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Zenclods"
      className="group flex items-center text-left whitespace-nowrap shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
    >
      {compact ? (
        <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-white/25 bg-black transition-transform duration-150 group-active:scale-95">
          <img
            src={ZENCLODS_LOGO_SRC}
            alt="Zenclods"
            className="h-5 w-auto max-w-none translate-x-[36%] object-cover object-left mix-blend-screen select-none"
            draggable={false}
          />
        </span>
      ) : (
        <img
          src={ZENCLODS_LOGO_SRC}
          alt="Zenclods"
          className={`${sizeClass} w-auto object-contain mix-blend-screen select-none transition-transform duration-150 group-active:scale-95`}
          draggable={false}
        />
      )}
    </button>
  );
}

interface KpiCardProps {
  label: string;
  value: string | number;
  detail: string;
  index?: number;
}

export function KpiCard({ label, value, detail, index = 0 }: KpiCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-5"
    >
      <p className="text-xs font-medium text-[#A3A3A3]">{label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-white tabular-nums">
        {value}
      </p>
      <p className="mt-1.5 text-xs text-[#737373]">{detail}</p>
    </motion.div>
  );
}

interface BarDatum {
  label: string;
  value: number;
}

export function MonoBarChart({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle?: string;
  data: BarDatum[];
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-5">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-[#737373]">{subtitle}</p>}
        </div>
        <span className="font-mono text-xs text-[#737373] tabular-nums">
          Total {data.reduce((s, d) => s + d.value, 0)}
        </span>
      </div>
      {data.length === 0 ? (
        <p className="py-8 text-center text-xs text-[#737373]">No records available yet.</p>
      ) : (
        <div className="space-y-3">
          {data.map((item, idx) => {
            const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="truncate text-[#D4D4D4]">{item.label}</span>
                  <span className="font-mono text-white tabular-nums">{item.value}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-sm bg-[#161616]">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.4, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                    style={{ width: `${pct}%`, transformOrigin: 'left' }}
                    className="h-full bg-white"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-14 animate-pulse rounded-lg border border-[#1A1A1A] bg-[#0D0D0D]"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] px-6 py-10 text-center">
      <h4 className="text-sm font-semibold text-white">{title}</h4>
      <p className="mx-auto mt-1.5 max-w-md text-xs text-[#737373]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black transition-transform active:scale-95 hover:bg-[#E5E5E5]"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

interface ModalSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function ModalSheet({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className={`relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#262626] bg-[#0A0A0A] sm:rounded-2xl ${maxWidthClass}`}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#2A2A2A] sm:hidden" />
            <div className="flex items-start justify-between gap-4 border-b border-[#1F1F1F] px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-white">{title}</h3>
                {subtitle && <p className="mt-0.5 text-xs text-[#8A8A8A]">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#262626] text-[#A3A3A3] transition-colors hover:border-white hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-5 py-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
