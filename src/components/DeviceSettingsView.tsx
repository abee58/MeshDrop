import React, {useEffect, useState} from 'react';
import QRCode from 'qrcode';
import {
  Bell,
  Check,
  Copy,
  Laptop,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import type {PlatformType} from '../types';
import {platformLabel} from '../lib/deviceDetect';
import {PWAInstallButton} from './PWAInstallButton';

interface DeviceSettingsViewProps {
  userName: string;
  deviceName: string;
  platform: PlatformType;
  browser: string;
  roomId: string;
  autoRoomId: string;
  customRoomId: string;
  clientIp: string;
  onSaveProfile: (userName: string, deviceName: string) => void;
  onSwitchRoom: (roomCode: string) => void;
  bgService: {
    keepAliveEnabled: boolean;
    toggleKeepAlive: (enabled: boolean) => void;
    wakeLockActive: boolean;
    wakeLockSupported: boolean;
    mediaSessionActive: boolean;
    swActive: boolean;
    notificationPermission: NotificationPermission;
    requestNotifications: () => Promise<NotificationPermission>;
  };
}

export const DeviceSettingsView: React.FC<DeviceSettingsViewProps> = ({
  userName,
  deviceName,
  platform,
  browser,
  roomId,
  autoRoomId,
  customRoomId,
  clientIp,
  onSaveProfile,
  onSwitchRoom,
  bgService,
}) => {
  const [draftUser, setDraftUser] = useState(userName);
  const [draftDevice, setDraftDevice] = useState(deviceName);
  const [draftRoom, setDraftRoom] = useState(customRoomId);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setDraftUser(userName);
    setDraftDevice(deviceName);
  }, [userName, deviceName]);

  useEffect(() => {
    setDraftRoom(customRoomId);
  }, [customRoomId]);

  const shareUrl = `${window.location.origin}${window.location.pathname}${roomId ? `?room=${encodeURIComponent(roomId)}` : ''}`;

  useEffect(() => {
    if (!roomId) return;
    QRCode.toDataURL(shareUrl, {width: 196, margin: 1, color: {dark: '#0F172A', light: '#FFFFFF'}})
      .then(setQrDataUrl)
      .catch(() => {});
  }, [shareUrl, roomId]);

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(draftUser, draftDevice);
  };

  const handleRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSwitchRoom(draftRoom);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Row 1: User Identity + Network Pairing QR */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            User Name & Device Identity
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            This name is shown to all other devices on your ISP, Wi-Fi, or LAN room.
          </p>

          <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="mesh-username"
                className="block text-xs font-medium text-slate-700"
              >
                Your User Name
              </label>
              <input
                id="mesh-username"
                type="text"
                value={draftUser}
                onChange={(e) => setDraftUser(e.target.value)}
                maxLength={40}
                required
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="mesh-devicename"
                className="block text-xs font-medium text-slate-700"
              >
                Device Name
              </label>
              <input
                id="mesh-devicename"
                type="text"
                value={draftDevice}
                onChange={(e) => setDraftDevice(e.target.value)}
                maxLength={48}
                required
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
              <span>
                Detected: {platformLabel(platform)} · {browser}
              </span>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                Save Identity
              </button>
            </div>
          </form>
        </section>

        {/* Network Room & QR Code Pairing */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                ISP / Wi-Fi Network Pairing
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Devices on the same ISP or Wi-Fi join{' '}
                <span className="font-mono text-slate-800">{autoRoomId}</span> automatically, or enter a shared room code.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-12 items-center">
            <div className="sm:col-span-7 space-y-3">
              <form onSubmit={handleRoomSubmit} className="space-y-2.5">
                <label htmlFor="mesh-room" className="block text-xs font-medium text-slate-700">
                  Custom Network Room Code
                </label>
                <div className="flex gap-2">
                  <input
                    id="mesh-room"
                    type="text"
                    value={draftRoom}
                    onChange={(e) => setDraftRoom(e.target.value.toUpperCase())}
                    placeholder={autoRoomId || 'e.g. HOME-WIFI'}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 uppercase focus:border-blue-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    Join
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Link Copied' : 'Copy Invite Link'}</span>
                </button>
                {customRoomId && (
                  <button
                    type="button"
                    onClick={() => onSwitchRoom('')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Auto ISP Group</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 tabular-nums">
                <Wifi className="h-3.5 w-3.5 text-slate-400" />
                <span>Detected IP: {clientIp || 'Localhost'}</span>
              </div>
            </div>

            <div className="sm:col-span-5 flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50 p-3">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="Pair another device QR code"
                  className="h-32 w-32 rounded bg-white p-1 border border-slate-200"
                />
              )}
              <span className="mt-2 font-mono text-[11px] font-semibold text-slate-800">
                {roomId}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Android Background Service & Transfer Persistence Guard */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-blue-600" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Android Background Service & Transfer Persistence
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Keeps file transfers, voice calls, and LAN discovery alive on Android & mobile devices using Screen Wake Lock, active MediaSession background guard, Service Worker caching, and automatic socket reconnection with transfer queuing.
            </p>
          </div>

          <button
            type="button"
            onClick={() => bgService.toggleKeepAlive(!bgService.keepAliveEnabled)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              bgService.keepAliveEnabled
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>
              {bgService.keepAliveEnabled ? 'Background Guard Active' : 'Enable Background Guard'}
            </span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-xs font-medium text-slate-500">Screen Wake Lock</div>
            <div className="mt-1 text-sm font-semibold text-slate-900">
              {bgService.wakeLockActive
                ? 'Locked Awake'
                : bgService.wakeLockSupported
                  ? 'Ready'
                  : 'Browser Limited'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Prevents screen sleep mid-transfer
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">Android Foreground Session</div>
            <div className="mt-1 text-sm font-semibold text-slate-900">
              {bgService.mediaSessionActive ? 'Running' : 'Auto on Transfer'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Holds Android OS media lock during uploads
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">PWA Service Worker</div>
            <div className="mt-1 text-sm font-semibold text-slate-900">
              {bgService.swActive ? 'Registered' : 'Initializing'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Offline shell & reconnect recovery
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">Transfer Alerts</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900 capitalize">
                {bgService.notificationPermission}
              </span>
              {bgService.notificationPermission !== 'granted' && (
                <button
                  type="button"
                  onClick={bgService.requestNotifications}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <Bell className="h-3 w-3" />
                  <span>Allow</span>
                </button>
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Alerts when files finish in background
            </div>
          </div>
        </div>
      </section>

      {/* Cross-Platform Install Hub (Mac, Windows PC, Android, iPhone) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-slate-700" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Cross-Platform App Installation
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Install MeshDrop as a standalone app on macOS, Windows PC, Android, and iPhone — no store account needed.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <div className="font-semibold text-slate-900">macOS & Windows PC</div>
            <p className="mt-1 text-slate-500 leading-relaxed">
              Click Install App in Chrome or Edge to pin MeshDrop to your Dock or Start Menu for full desktop screen sharing.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900">Android</div>
            <p className="mt-1 text-slate-500 leading-relaxed">
              Tap Install App in Chrome, then keep Background Guard active so large transfers do not disconnect when switching apps.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900">iPhone & iPad (iOS)</div>
            <p className="mt-1 text-slate-500 leading-relaxed">
              Open in Safari, tap Share, and choose Add to Home Screen for full-screen LAN drops, calls, and camera mirroring.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900">Same Wi-Fi / ISP</div>
            <p className="mt-1 text-slate-500 leading-relaxed">
              Every device on the same ISP or Wi-Fi auto-joins your LAN group; use the QR code above to link across networks.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
