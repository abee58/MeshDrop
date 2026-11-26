import React, {useEffect, useRef, useState} from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  MonitorPlay,
  PhoneCall,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {AccessLevel, DevicePeer} from '../types';
import {platformLabel} from '../lib/deviceDetect';
import {PlatformIcon} from './PlatformIcon';

interface DevicesViewProps {
  selfId: string;
  userName: string;
  deviceName: string;
  roomId: string;
  clientIp: string;
  peers: DevicePeer[];
  defaultAccess: AccessLevel;
  peerPermissions: Record<string, AccessLevel>;
  onUpdateDefaultAccess: (level: AccessLevel) => void;
  onUpdatePeerAccess: (peerId: string, level: AccessLevel) => void;
  onMessagePeer: (peerId: string) => void;
  onQuickSendFiles: (peerId: string, files: File[]) => void;
  onCallPeer: (peer: DevicePeer) => void;
  onWatchMirror: (peerId: string) => void;
  onEditProfile: () => void;
}

export const DevicesView: React.FC<DevicesViewProps> = ({
  selfId,
  userName,
  deviceName,
  roomId,
  clientIp,
  peers,
  defaultAccess,
  peerPermissions,
  onUpdateDefaultAccess,
  onUpdatePeerAccess,
  onMessagePeer,
  onQuickSendFiles,
  onCallPeer,
  onWatchMirror,
  onEditProfile,
}) => {
  const [search, setSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState<'all' | AccessLevel>('all');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSendPeerIdRef = useRef<string | null>(null);

  const shareUrl = `${window.location.origin}${window.location.pathname}${roomId ? `?room=${encodeURIComponent(roomId)}` : ''}`;

  useEffect(() => {
    if (!roomId) return;
    QRCode.toDataURL(shareUrl, {width: 168, margin: 1, color: {dark: '#0F172A', light: '#FFFFFF'}})
      .then(setQrDataUrl)
      .catch(() => {});
  }, [shareUrl, roomId]);

  const otherPeers = peers.filter((p) => p.id !== selfId);

  const filteredPeers = otherPeers.filter((peer) => {
    const perm = peerPermissions[peer.id] ?? defaultAccess;
    if (accessFilter !== 'all' && perm !== accessFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        peer.userName.toLowerCase().includes(q) ||
        peer.deviceName.toLowerCase().includes(q) ||
        peer.ipLabel.toLowerCase().includes(q) ||
        platformLabel(peer.platform).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const triggerQuickFileSend = (peerId: string) => {
    pendingSendPeerIdRef.current = peerId;
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0 && pendingSendPeerIdRef.current) {
      onQuickSendFiles(pendingSendPeerIdRef.current, files);
    }
    e.target.value = '';
  };

  const allowedCount = otherPeers.filter(
    (p) => (peerPermissions[p.id] ?? defaultAccess) !== 'blocked'
  ).length;
  const readOnlyCount = otherPeers.filter(
    (p) => (peerPermissions[p.id] ?? defaultAccess) === 'readonly'
  ).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Top Network Summary Strip (single-elevation hairline container) */}
      <section className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-4 md:divide-x md:divide-slate-200 md:gap-0">
        <div className="md:pr-5">
          <div className="text-xs font-medium text-slate-500">This Device</div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="font-display text-base font-semibold text-slate-900 truncate">
              {userName}
            </span>
            <button
              type="button"
              onClick={onEditProfile}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer"
            >
              Rename
            </button>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 truncate">{deviceName}</div>
        </div>

        <div className="md:px-5">
          <div className="text-xs font-medium text-slate-500">ISP / LAN Network Group</div>
          <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
            {roomId || 'Connecting...'}
          </div>
          <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
            IP {clientIp || 'Detecting'}
          </div>
        </div>

        <div className="md:px-5">
          <div className="text-xs font-medium text-slate-500">Discovered Peers</div>
          <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
            {otherPeers.length} online
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {allowedCount} allowed · {readOnlyCount} read-only
          </div>
        </div>

        <div className="md:pl-5">
          <div className="text-xs font-medium text-slate-500">Default Access for New Devices</div>
          <div className="mt-1.5 inline-flex rounded-lg bg-slate-100 p-0.5">
            {(['full', 'readonly', 'blocked'] as AccessLevel[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => onUpdateDefaultAccess(level)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  defaultAccess === level
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {level === 'full' ? 'Full' : level === 'readonly' ? 'Read-Only' : 'Block'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main Devices & Access Control Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Connected Network Devices
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Control who can receive files, access synced folders, call, or control your mirrored screen.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search user, device, IP..."
                className="w-52 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              {(['all', 'full', 'readonly', 'blocked'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setAccessFilter(tab)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    accessFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all'
                    ? 'All'
                    : tab === 'full'
                      ? 'Full Access'
                      : tab === 'readonly'
                        ? 'Read-Only'
                        : 'Blocked'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {otherPeers.length === 0 ? (
          <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-12 items-center">
            <div className="md:col-span-8 space-y-3">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Waiting for other devices on your Wi-Fi or ISP network
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                Open MeshDrop on your Mac, Windows PC, Android phone, or iPhone connected to the same
                network — devices automatically appear here. You can also scan the QR code or share
                the network link to pair instantly across routers.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? 'Copied Network Link' : 'Copy Pairing Link'}</span>
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Second Window to Test Live</span>
                </a>
              </div>
            </div>

            <div className="md:col-span-4 flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Scan to join MeshDrop LAN room"
                  className="h-36 w-36 rounded-md bg-white p-1.5 border border-slate-200"
                />
              ) : (
                <div className="h-36 w-36 rounded-md bg-slate-200" />
              )}
              <div className="mt-2.5 text-center text-xs text-slate-600">
                Scan from Android or iPhone camera
              </div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                {roomId}
              </div>
            </div>
          </div>
        ) : filteredPeers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No connected devices match the current filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredPeers.map((peer) => {
              const perm = peerPermissions[peer.id] ?? defaultAccess;
              return (
                <div
                  key={peer.id}
                  className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70 lg:flex-row lg:items-center lg:justify-between"
                >
                  {/* Peer Identity */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 shrink-0">
                      <PlatformIcon platform={peer.platform} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-semibold text-slate-900 truncate">
                          {peer.userName}
                        </span>
                        <span className="text-xs text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-slate-600 truncate">{peer.deviceName}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{platformLabel(peer.platform)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{peer.ipLabel}</span>
                        {peer.isScreenSharing && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-blue-700">Sharing Screen</span>
                          </>
                        )}
                        {peer.isInCall && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-emerald-700">In Voice Call</span>
                          </>
                        )}
                        {peer.wakeLockActive && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Background Guard On</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Access Control & Quick Actions */}
                  <div className="flex flex-wrap items-center gap-3 lg:justify-end">
                    <div
                      className="inline-flex items-center rounded-lg bg-slate-100 p-0.5"
                      role="group"
                      aria-label={`Access permission for ${peer.userName}`}
                    >
                      <button
                        type="button"
                        onClick={() => onUpdatePeerAccess(peer.id, 'full')}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          perm === 'full'
                            ? 'bg-white text-emerald-800 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Full Access</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePeerAccess(peer.id, 'readonly')}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          perm === 'readonly'
                            ? 'bg-white text-amber-800 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Shield className="h-3.5 w-3.5" />
                        <span>Read-Only</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePeerAccess(peer.id, 'blocked')}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          perm === 'blocked'
                            ? 'bg-white text-red-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>Block</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={perm === 'blocked'}
                        onClick={() => onMessagePeer(peer.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Message</span>
                      </button>
                      <button
                        type="button"
                        disabled={perm === 'blocked'}
                        onClick={() => triggerQuickFileSend(peer.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Send File</span>
                      </button>
                      <button
                        type="button"
                        disabled={perm === 'blocked'}
                        onClick={() => onCallPeer(peer)}
                        title={`Voice call ${peer.userName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                      </button>
                      {peer.isScreenSharing && perm !== 'blocked' && (
                        <button
                          type="button"
                          onClick={() => onWatchMirror(peer.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          <MonitorPlay className="h-3.5 w-3.5" />
                          <span>Mirror</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Permission Guide Strip */}
      <section className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-3 md:divide-x md:divide-slate-200 md:gap-0">
        <div className="md:pr-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <UserCheck className="h-4 w-4 text-emerald-700" />
            <span>Full Access (Read & Write)</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Can exchange messages, send and receive files, update shared sync folders, voice call, and use remote pointer control.
          </p>
        </div>
        <div className="md:px-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Shield className="h-4 w-4 text-amber-700" />
            <span>Read-Only Access</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Can view and download files you share and watch your mirrored screen, but cannot overwrite synced files or control your screen.
          </p>
        </div>
        <div className="md:pl-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <ShieldAlert className="h-4 w-4 text-red-700" />
            <span>Blocked / No Share</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Excluded from broadcasts, shared sync files, direct messages, file drops, voice calls, and screen mirroring sessions.
          </p>
        </div>
      </section>
    </div>
  );
};
