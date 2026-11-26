import React from 'react';
import {
  FolderSync,
  MessageSquare,
  MonitorPlay,
  Music,
  PhoneCall,
  Radar,
  Settings,
} from 'lucide-react';
import type {ActiveTab} from '../types';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onlineCount: number;
  activeTransfersCount: number;
  activeScreenSharesCount: number;
  isInCall: boolean;
  isMusicPlaying: boolean;
  roomId: string;
  userName: string;
}

const NAV_ITEMS: {id: ActiveTab; label: string; shortLabel: string; icon: React.ComponentType<{className?: string}>}[] = [
  {id: 'devices', label: 'Devices & Access', shortLabel: 'Devices', icon: Radar},
  {id: 'messenger', label: 'Messenger & Drop', shortLabel: 'Drop', icon: MessageSquare},
  {id: 'screen', label: 'Screen & Mirror', shortLabel: 'Mirror', icon: MonitorPlay},
  {id: 'voice', label: 'Voice Call', shortLabel: 'Voice', icon: PhoneCall},
  {id: 'music', label: 'Music Sync', shortLabel: 'Music', icon: Music},
  {id: 'sync', label: 'File Sync', shortLabel: 'Sync', icon: FolderSync},
  {id: 'settings', label: 'Device & Service', shortLabel: 'Setup', icon: Settings},
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onlineCount,
  activeTransfersCount,
  activeScreenSharesCount,
  isInCall,
  isMusicPlaying,
  roomId,
  userName,
}) => {
  const getCountText = (id: ActiveTab): string | null => {
    if (id === 'devices') return String(onlineCount);
    if (id === 'messenger' && activeTransfersCount > 0) return `${activeTransfersCount} active`;
    if (id === 'screen' && activeScreenSharesCount > 0) return `${activeScreenSharesCount} live`;
    if (id === 'voice' && isInCall) return 'Live';
    if (id === 'music' && isMusicPlaying) return 'Playing';
    return null;
  };

  return (
    <>
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex lg:w-62 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white lg:shrink-0">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <img
            src="/icon.svg"
            alt="MeshDrop"
            className="h-7 w-7 rounded-md shrink-0"
          />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            MeshDrop
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const meta = getCountText(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {meta && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {meta}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="text-xs font-medium text-slate-900 truncate">{userName}</div>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-xs text-slate-500 tabular-nums truncate">
            <span>Network</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-700">{roomId || 'Connecting...'}</span>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar (compact <= 60px to stay well under 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-around border-t border-slate-200 bg-white/95 backdrop-blur-sm px-1 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                isActive ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
