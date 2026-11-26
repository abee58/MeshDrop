import React from 'react';
import {QrCode} from 'lucide-react';
import type {ActiveTab} from '../types';
import {PWAInstallButton} from './PWAInstallButton';

interface TopBarProps {
  activeTab: ActiveTab;
  roomId: string;
  clientIp: string;
  connectionState: 'connecting' | 'connected' | 'reconnecting';
  peerCount: number;
  onOpenSetup: () => void;
}

const TAB_TITLES: Record<ActiveTab, string> = {
  devices: 'Devices & Access',
  messenger: 'Messenger & Drop',
  screen: 'Screen & Mirror',
  voice: 'Voice Call',
  music: 'Music Sync',
  sync: 'File Sync',
  settings: 'Device & Background Service',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  roomId,
  clientIp,
  connectionState,
  peerCount,
  onOpenSetup,
}) => {
  return (
    <header className="flex h-14 lg:h-16 items-center justify-between gap-4 lg:gap-8 border-b border-slate-200 bg-white px-4 lg:px-6 shrink-0">
      {/* Zone 1: Brand / Contextual Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 lg:hidden whitespace-nowrap shrink-0">
          MeshDrop
        </span>
        <span className="text-slate-300 lg:hidden" aria-hidden="true">
          /
        </span>
        <h1 className="font-display text-sm lg:text-base font-semibold text-slate-900 truncate whitespace-nowrap">
          {TAB_TITLES[activeTab]}
        </h1>
      </div>

      {/* Zone 2: Clean Unboxed Network Context (zero-pill metadata) */}
      <div className="hidden md:flex items-center gap-2.5 text-xs text-slate-500 whitespace-nowrap min-w-0">
        <span className="font-mono text-slate-800 tabular-nums">{roomId || 'Discovering'}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">{clientIp || 'Local LAN'}</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">
          {peerCount} {peerCount === 1 ? 'device' : 'devices'}
        </span>
        <span aria-hidden="true">·</span>
        <span
          className={
            connectionState === 'connected'
              ? 'text-emerald-700 font-medium'
              : 'text-amber-700 font-medium'
          }
        >
          {connectionState === 'connected'
            ? 'Connected'
            : connectionState === 'reconnecting'
              ? 'Reconnecting'
              : 'Connecting'}
        </span>
      </div>

      {/* Zone 3: Primary Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        <PWAInstallButton compact />
        <button
          type="button"
          onClick={onOpenSetup}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <QrCode className="h-3.5 w-3.5 text-slate-600" />
          <span>Pair Device</span>
        </button>
      </div>
    </header>
  );
};
