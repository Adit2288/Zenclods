import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Radio,
  type LucideIcon,
} from 'lucide-react';
import type { User } from '../shared/types';
import { AnimatedBackground } from './AnimatedBackground';
import { SentinelLogo } from './MonochromePrimitives';

export interface NavItem {
  id: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  badgeCount?: number;
}

interface AppShellProps {
  user: User;
  roleLabel: string;
  jurisdictionLabel: string;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onLogout: () => void;
  onSecretAdminTrigger: () => void;
  onQuickSos?: () => void;
  activeSosCount?: number;
  children: React.ReactNode;
}

export function AppShell({
  user,
  roleLabel,
  jurisdictionLabel,
  navItems,
  activeTab,
  onSelectTab,
  onLogout,
  onSecretAdminTrigger,
  onQuickSos,
  activeSosCount = 0,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const currentNav = navItems.find((item) => item.id === activeTab) ?? navItems[0];

  return (
    <div className="relative flex min-h-screen bg-black text-white">
      <AnimatedBackground variant="ambient" />
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`relative z-20 hidden shrink-0 flex-col border-r border-[#1F1F1F] bg-[#050505]/90 backdrop-blur-md transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-[#1F1F1F] ${
            collapsed ? 'justify-center gap-1.5 px-2' : 'justify-between px-4'
          }`}
        >
          <SentinelLogo
            compact={collapsed}
            size="md"
            onSecretAdminTrigger={onSecretAdminTrigger}
          />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#1F1F1F] text-[#A3A3A3] transition-colors hover:border-white hover:text-white"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary portal navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive ? 'text-black' : 'text-[#A3A3A3] hover:bg-[#111111] hover:text-white'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="desktop-sidebar-active"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-white"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                {!collapsed && (
                  <span className="relative z-10 flex-1 truncate">{item.label}</span>
                )}
                {!collapsed && item.badgeCount !== undefined && item.badgeCount > 0 && (
                  <span
                    className={`relative z-10 font-mono text-[11px] tabular-nums ${
                      isActive ? 'text-black' : 'text-white'
                    }`}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#1F1F1F] p-3">
          {!collapsed && (
            <div className="mb-3 px-2">
              <p className="truncate text-xs font-semibold text-white">{user.name}</p>
              <p className="mt-0.5 truncate text-[11px] text-[#737373]">
                {roleLabel} · {jurisdictionLabel}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-white hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Compact 52px mobile, 64px desktop) */}
        <header className="sticky top-0 z-30 flex h-13 items-center justify-between gap-4 border-b border-[#1F1F1F] bg-black/90 px-4 backdrop-blur-md lg:h-16 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="lg:hidden">
              <SentinelLogo size="sm" onSecretAdminTrigger={onSecretAdminTrigger} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {currentNav?.label ?? 'Zenclods'}
              </p>
              <p className="hidden truncate text-xs text-[#737373] sm:block">
                {roleLabel} · {jurisdictionLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {onQuickSos && (
              <button
                type="button"
                onClick={onQuickSos}
                className="hidden items-center gap-2 rounded-lg border border-white bg-white px-3.5 py-2 text-xs font-bold text-black transition-transform active:scale-95 hover:bg-[#E5E5E5] sm:inline-flex whitespace-nowrap"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>{activeSosCount > 0 ? `SOS Active (${activeSosCount})` : 'Emergency SOS'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[#262626] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-white hover:text-white lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-32 lg:px-8 lg:pt-8 lg:pb-24">
          {children}
        </main>
      </div>

      {/* Mobile Floating SOS Button (Citizens) */}
      {onQuickSos && (
        <button
          type="button"
          onClick={onQuickSos}
          aria-label="Trigger Emergency SOS"
          className="fixed bottom-16 left-3 z-40 flex h-10 items-center gap-1.5 rounded-full border border-white bg-white px-3.5 text-xs font-bold text-black shadow-[0_0_20px_rgba(255,255,255,0.25)] transition-transform active:scale-95 lg:hidden"
        >
          <Radio className="h-3.5 w-3.5" />
          <span>SOS</span>
        </button>
      )}

      {/* Mobile Native Frosted-Black Bottom Navigation Bar (56px height -> total sticky <= 13% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1F1F1F] bg-black/92 backdrop-blur-md lg:hidden"
      >
        <div
          className="mx-auto grid h-14 max-w-lg items-center px-1"
          style={{ gridTemplateColumns: `repeat(${Math.min(navItems.length, 5)}, minmax(0, 1fr))` }}
        >
          {navItems.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg transition-colors ${
                  isActive ? 'text-white' : 'text-[#737373]'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.7]'}`} />
                <span className="max-w-full truncate px-1 text-[10px] font-medium">
                  {item.shortLabel || item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
