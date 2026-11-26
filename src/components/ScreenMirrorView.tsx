import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  Check,
  Clipboard,
  Copy,
  Maximize2,
  MonitorPlay,
  MonitorStop,
  MousePointer2,
  Send,
  Shield,
} from 'lucide-react';
import type {DevicePeer, RemotePointerEvent} from '../types';
import {PlatformIcon} from './PlatformIcon';

interface ScreenMirrorViewProps {
  selfId: string;
  peers: DevicePeer[];
  localScreenStream: MediaStream | null;
  localShareMode: 'screen' | 'camera' | null;
  screenAllowControl: boolean;
  remoteScreenStream: MediaStream | null;
  viewingHostId: string | null;
  remotePointers: RemotePointerEvent[];
  lastRemoteClipboard: {fromUserName: string; text: string; timestamp: number} | null;
  onStartShare: (mode: 'screen' | 'camera', allowControl: boolean) => void;
  onStopShare: () => void;
  onUpdateAllowControl: (allow: boolean) => void;
  onRequestView: (hostId: string) => void;
  onStopViewing: () => void;
  onSendRemoteInput: (
    hostId: string,
    kind: 'move' | 'click' | 'clipboard',
    x?: number,
    y?: number,
    text?: string
  ) => void;
}

export const ScreenMirrorView: React.FC<ScreenMirrorViewProps> = ({
  selfId,
  peers,
  localScreenStream,
  localShareMode,
  screenAllowControl,
  remoteScreenStream,
  viewingHostId,
  remotePointers,
  lastRemoteClipboard,
  onStartShare,
  onStopShare,
  onUpdateAllowControl,
  onRequestView,
  onStopViewing,
  onSendRemoteInput,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [resolution, setResolution] = useState('');
  const [remoteClipDraft, setRemoteClipDraft] = useState('');
  const [copiedRemoteClip, setCopiedRemoteClip] = useState(false);
  const lastMoveSentRef = useRef(0);

  const sharingPeers = peers.filter((p) => p.id !== selfId && p.isScreenSharing);
  const viewingHost = peers.find((p) => p.id === viewingHostId) || null;
  const activeStream = remoteScreenStream || localScreenStream;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (activeStream) {
      el.srcObject = activeStream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
      setResolution('');
    }
  }, [activeStream]);

  const handleVideoMetadata = () => {
    const el = videoRef.current;
    if (el && el.videoWidth && el.videoHeight) {
      setResolution(`${el.videoWidth} × ${el.videoHeight}`);
    }
  };

  const handlePointerInteraction = (
    e: React.MouseEvent<HTMLDivElement>,
    kind: 'move' | 'click'
  ) => {
    if (!viewingHostId || !remoteScreenStream) return;
    if (kind === 'move' && Date.now() - lastMoveSentRef.current < 70) return;
    lastMoveSentRef.current = Date.now();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onSendRemoteInput(viewingHostId, kind, x, y);
  };

  const handleFullscreen = () => {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      stageRef.current.requestFullscreen().catch(() => {});
    }
  };

  const handlePushClipboard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingHostId || !remoteClipDraft.trim()) return;
    onSendRemoteInput(viewingHostId, 'clipboard', 0, 0, remoteClipDraft.trim());
    setRemoteClipDraft('');
  };

  const handleCopyReceivedClipboard = async () => {
    if (!lastRemoteClipboard) return;
    try {
      await navigator.clipboard.writeText(lastRemoteClipboard.text);
      setCopiedRemoteClip(true);
      window.setTimeout(() => setCopiedRemoteClip(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Control Toolbar */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Screen Sharing & Device Mirroring
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Low-latency WebRTC mirroring across Mac, PC, Android, and iPhone with remote pointer & clipboard relay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={screenAllowControl}
              onChange={(e) => onUpdateAllowControl(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>Allow Remote Pointer & Paste</span>
          </label>

          {!localScreenStream ? (
            <>
              <button
                type="button"
                onClick={() => onStartShare('screen', screenAllowControl)}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                <MonitorPlay className="h-4 w-4" />
                <span>Share Screen</span>
              </button>
              <button
                type="button"
                onClick={() => onStartShare('camera', screenAllowControl)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>Mirror Camera</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStopShare}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <MonitorStop className="h-4 w-4" />
              <span>Stop Mirroring ({localShareMode === 'camera' ? 'Camera' : 'Screen'})</span>
            </button>
          )}
        </div>
      </section>

      {/* Main Split: Live Streams Sidebar + Mirror Stage */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside className="rounded-xl border border-slate-200 bg-white lg:col-span-3 flex flex-col">
          <div className="border-b border-slate-200 px-4 py-3.5">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Active Network Mirrors
            </h3>
          </div>
          <div className="p-3 space-y-2 flex-1">
            {sharingPeers.length === 0 ? (
              <div className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500 leading-relaxed">
                No other device is sharing a screen right now. Click <strong>Share Screen</strong> on
                a PC/Mac or <strong>Mirror Camera</strong> on a phone to broadcast live.
              </div>
            ) : (
              sharingPeers.map((peer) => {
                const isWatching = viewingHostId === peer.id;
                return (
                  <div
                    key={peer.id}
                    className={`rounded-lg border p-3 ${
                      isWatching ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <PlatformIcon platform={peer.platform} className="h-4 w-4 text-slate-600" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {peer.userName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {peer.screenShareMode === 'camera' ? 'Camera Mirror' : 'Desktop Screen'} ·{' '}
                          {peer.screenShareAllowControl ? 'Interactive' : 'View-Only'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => (isWatching ? onStopViewing() : onRequestView(peer.id))}
                      className={`mt-2.5 w-full rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isWatching
                          ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {isWatching ? 'Disconnect' : 'Connect & View'}
                    </button>
                  </div>
                );
              })
            )}

            {lastRemoteClipboard && localScreenStream && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900">
                  <span className="flex items-center gap-1.5">
                    <Clipboard className="h-3.5 w-3.5 text-blue-600" />
                    Remote Clipboard
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyReceivedClipboard}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {copiedRemoteClip ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedRemoteClip ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  From {lastRemoteClipboard.fromUserName}
                </div>
                <pre className="mt-1.5 max-h-24 overflow-auto rounded border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-800 whitespace-pre-wrap break-all">
                  {lastRemoteClipboard.text}
                </pre>
              </div>
            )}
          </div>
        </aside>

        {/* High-Contrast Mirror Stage */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-9 overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">
                {viewingHost
                  ? `Viewing ${viewingHost.userName} (${viewingHost.deviceName})`
                  : localScreenStream
                    ? 'Broadcasting Your Screen Preview'
                    : 'Mirror Viewport'}
              </span>
              {resolution && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{resolution}</span>
                </>
              )}
              {viewingHost && !viewingHost.screenShareAllowControl && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <Shield className="h-3 w-3" />
                    View-Only
                  </span>
                </>
              )}
            </div>

            {activeStream && (
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setFitMode('contain')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      fitMode === 'contain' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Fit
                  </button>
                  <button
                    type="button"
                    onClick={() => setFitMode('cover')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      fitMode === 'cover' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Fill
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleFullscreen}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Fullscreen</span>
                </button>
              </div>
            )}
          </div>

          <div
            ref={stageRef}
            onMouseMove={(e) => handlePointerInteraction(e, 'move')}
            onClick={(e) => handlePointerInteraction(e, 'click')}
            className="relative flex aspect-video w-full items-center justify-center bg-slate-950 select-none overflow-hidden"
          >
            {activeStream ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted={Boolean(localScreenStream && !remoteScreenStream)}
                  onLoadedMetadata={handleVideoMetadata}
                  className={`h-full w-full ${
                    fitMode === 'cover' ? 'object-cover' : 'object-contain'
                  }`}
                />

                {/* Remote Pointer Markers shown on Host Preview */}
                {localScreenStream &&
                  !remoteScreenStream &&
                  remotePointers.map((pt) => (
                    <div
                      key={`${pt.fromId}-${pt.timestamp}`}
                      style={{left: `${pt.x * 100}%`, top: `${pt.y * 100}%`}}
                      className="pointer-events-none absolute -translate-x-1 -translate-y-1 flex items-center gap-1"
                    >
                      <MousePointer2
                        className={`h-5 w-5 ${
                          pt.kind === 'click' ? 'text-amber-400 scale-125' : 'text-blue-400'
                        } drop-shadow`}
                      />
                      <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-medium text-white shadow">
                        {pt.fromUserName}
                        {pt.kind === 'click' ? ' clicked' : ''}
                      </span>
                    </div>
                  ))}
              </>
            ) : (
              <div className="max-w-md px-6 text-center text-slate-300">
                <MonitorPlay className="mx-auto h-10 w-10 text-slate-500" />
                <h3 className="mt-3 font-display text-base font-semibold text-white">
                  Ready for AnyDesk-Style LAN Mirroring
                </h3>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                  Share your desktop screen or mobile camera, or connect to any live device on the left.
                  Full-access viewers can point, click-highlight, and push clipboard text straight to the host.
                </p>
              </div>
            )}
          </div>

          {/* Remote Clipboard Push Bar when viewing another peer */}
          {viewingHost && remoteScreenStream && (
            <form
              onSubmit={handlePushClipboard}
              className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3"
            >
              <input
                type="text"
                value={remoteClipDraft}
                onChange={(e) => setRemoteClipDraft(e.target.value)}
                placeholder={`Push text or link to ${viewingHost.userName}'s clipboard...`}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!remoteClipDraft.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send to Host</span>
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
