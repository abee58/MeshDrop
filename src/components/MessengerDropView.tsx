import React, {useEffect, useRef, useState} from 'react';
import {
  CheckSquare,
  Download,
  FileUp,
  Paperclip,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {AccessLevel, ChatMessage, DevicePeer, FileTransferItem} from '../types';
import {formatBytes, formatClockTime, formatSpeed, platformLabel} from '../lib/deviceDetect';
import {PlatformIcon} from './PlatformIcon';

interface MessengerDropViewProps {
  selfId: string;
  peers: DevicePeer[];
  messages: ChatMessage[];
  transfers: FileTransferItem[];
  selectedPeerId: string; // 'all' or peerId
  defaultAccess: AccessLevel;
  peerPermissions: Record<string, AccessLevel>;
  onSelectPeer: (peerId: string) => void;
  onSendMessage: (toId: string, text: string) => void;
  onSendFiles: (files: File[], toIds: string[] | 'all', permission: 'full' | 'readonly') => void;
  onTogglePauseTransfer: (id: string) => void;
  onCancelTransfer: (id: string) => void;
  onClearHistory: () => void;
}

export const MessengerDropView: React.FC<MessengerDropViewProps> = ({
  selfId,
  peers,
  messages,
  transfers,
  selectedPeerId,
  defaultAccess,
  peerPermissions,
  onSelectPeer,
  onSendMessage,
  onSendFiles,
  onTogglePauseTransfer,
  onCancelTransfer,
  onClearHistory,
}) => {
  const [draft, setDraft] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [shareScope, setShareScope] = useState<'all' | 'selected'>('all');
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [transferPermission, setTransferPermission] = useState<'full' | 'readonly'>('full');

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatAttachRef = useRef<HTMLInputElement | null>(null);

  const otherPeers = peers.filter((p) => p.id !== selfId);
  const activePeer = otherPeers.find((p) => p.id === selectedPeerId) || null;

  const visibleMessages = messages.filter((m) => {
    if (selectedPeerId === 'all') {
      return m.toId === 'all';
    }
    return (
      (m.fromId === selectedPeerId && m.toId === selfId) ||
      (m.fromId === selfId && m.toId === selectedPeerId)
    );
  });

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [visibleMessages.length, selectedPeerId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendMessage(selectedPeerId, draft);
    setDraft('');
  };

  const resolveDropTargets = (): string[] | 'all' => {
    if (shareScope === 'selected') {
      return selectedRecipients;
    }
    return 'all';
  };

  const handleDropFiles = (files: File[]) => {
    if (files.length === 0) return;
    const targets = resolveDropTargets();
    if (Array.isArray(targets) && targets.length === 0) return;
    onSendFiles(files, targets, transferPermission);
  };

  const toggleRecipient = (peerId: string) => {
    setSelectedRecipients((prev) =>
      prev.includes(peerId) ? prev.filter((id) => id !== peerId) : [...prev, peerId]
    );
  };

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Column: Channels & LAN Devices */}
      <aside className="rounded-xl border border-slate-200 bg-white lg:col-span-3 flex flex-col max-h-[680px]">
        <div className="border-b border-slate-200 px-4 py-3.5">
          <h2 className="font-display text-sm font-semibold text-slate-900">LAN Channels</h2>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          <button
            type="button"
            onClick={() => onSelectPeer('all')}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer ${
              selectedPeerId === 'all'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">All Network Devices</div>
              <div
                className={`text-[11px] tabular-nums ${
                  selectedPeerId === 'all' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {otherPeers.length} connected
              </div>
            </div>
          </button>

          {otherPeers.map((peer) => {
            const perm = peerPermissions[peer.id] ?? defaultAccess;
            const isSelected = selectedPeerId === peer.id;
            return (
              <button
                key={peer.id}
                type="button"
                onClick={() => onSelectPeer(peer.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer ${
                  isSelected ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <PlatformIcon platform={peer.platform} className="h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">{peer.userName}</div>
                  <div
                    className={`text-[11px] truncate ${
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {platformLabel(peer.platform)}
                    {perm !== 'full' ? ` · ${perm === 'readonly' ? 'Read-Only' : 'Blocked'}` : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Center Column: Real-Time LAN Messenger */}
      <section className="rounded-xl border border-slate-200 bg-white lg:col-span-5 flex flex-col h-[540px] lg:h-[680px]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900 truncate">
              {activePeer ? activePeer.userName : 'Broadcast to Local Network'}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {activePeer
                ? `${activePeer.deviceName} · ${activePeer.ipLabel}`
                : 'Messages & dropped files reach all allowed devices on your LAN'}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {visibleMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-slate-700">No messages yet</p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                Send a message, paste a link, or attach files to drop directly onto{' '}
                {activePeer ? activePeer.userName : 'every device on your Wi-Fi'}.
              </p>
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isSelf = msg.fromId === selfId;
              const matchedTransfer = msg.attachment
                ? transfers.find((t) => t.id === msg.attachment?.transferId)
                : undefined;
              const downloadUrl = msg.attachment?.downloadUrl || matchedTransfer?.downloadUrl;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                >
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="font-medium text-slate-700">
                      {isSelf ? 'You' : msg.fromUserName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatClockTime(msg.timestamp)}</span>
                  </div>
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      isSelf
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-900'
                    }`}
                  >
                    {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}

                    {msg.attachment && (
                      <div
                        className={`mt-2 flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-xs ${
                          isSelf
                            ? 'bg-blue-700/70 text-white'
                            : 'border border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{msg.attachment.fileName}</div>
                          <div
                            className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                              isSelf ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {formatBytes(msg.attachment.fileSize)}
                            {msg.attachment.permission === 'readonly' ? ' · Read-Only' : ''}
                          </div>
                        </div>
                        {downloadUrl && (
                          <a
                            href={downloadUrl}
                            download={msg.attachment.fileName}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold shrink-0 ${
                              isSelf
                                ? 'bg-white text-blue-700 hover:bg-blue-50'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                            }`}
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Save</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={chatEndRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-slate-200 p-3"
        >
          <input
            ref={chatAttachRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) {
                const target = selectedPeerId === 'all' ? 'all' : [selectedPeerId];
                onSendFiles(files, target, transferPermission);
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => chatAttachRef.current?.click()}
            title="Attach file to thread"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 shrink-0 cursor-pointer"
          >
            <Paperclip className="h-4 w-4" />
          </button>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              activePeer ? `Message ${activePeer.userName}...` : 'Send message or link to network...'
            }
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send</span>
          </button>
        </form>
      </section>

      {/* Right Column: Targeted File Drop & Transfer Queue */}
      <section className="rounded-xl border border-slate-200 bg-white lg:col-span-4 flex flex-col max-h-[680px]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Quick Data Drop & Queue
          </h2>
          {transfers.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* Share Target & Read-Only Controls */}
        <div className="space-y-3 border-b border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Share With</span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setShareScope('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  shareScope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                All Allowed
              </button>
              <button
                type="button"
                onClick={() => setShareScope('selected')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  shareScope === 'selected' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Pick Devices
              </button>
            </div>
          </div>

          {shareScope === 'selected' && (
            <div className="max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1">
              {otherPeers.length === 0 ? (
                <div className="px-2 py-1 text-xs text-slate-500">No other devices online.</div>
              ) : (
                otherPeers.map((p) => {
                  const checked = selectedRecipients.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleRecipient(p.id)}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-white cursor-pointer"
                    >
                      {checked ? (
                        <CheckSquare className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="font-medium truncate">{p.userName}</span>
                      <span className="text-slate-400 truncate">({p.deviceName})</span>
                    </button>
                  );
                })
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Transfer Access</span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setTransferPermission('full')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  transferPermission === 'full'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Full Access
              </button>
              <button
                type="button"
                onClick={() => setTransferPermission('readonly')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  transferPermission === 'readonly'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Read-Only
              </button>
            </div>
          </div>

          {/* Drag-and-Drop Zone */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              handleDropFiles(files);
              e.target.value = '';
            }}
          />
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const files = Array.from(e.dataTransfer.files);
              handleDropFiles(files);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-blue-600 bg-blue-50/70'
                : 'border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100/60'
            }`}
          >
            <FileUp className="h-5 w-5 text-blue-600" />
            <div className="mt-2 text-xs font-semibold text-slate-900">
              Drop files here or click to select
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Photos, videos, APKs, documents, archives
            </div>
          </div>
        </div>

        {/* Live Transfer Queue */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {transfers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Active and completed LAN file transfers appear here with live transfer speed.
            </div>
          ) : (
            transfers.map((tx) => (
              <div key={tx.id} className="px-4 py-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {tx.fileName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      <span>{tx.direction === 'send' ? 'Sending' : `From ${tx.fromUserName}`}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(tx.fileSize)}</span>
                      {tx.status === 'transferring' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-700">{formatSpeed(tx.speedBps)}</span>
                        </>
                      )}
                      {tx.permission === 'readonly' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700">Read-Only</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {tx.direction === 'send' &&
                      (tx.status === 'transferring' || tx.status === 'paused') && (
                        <>
                          <button
                            type="button"
                            onClick={() => onTogglePauseTransfer(tx.id)}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                            title={tx.status === 'paused' ? 'Resume' : 'Pause'}
                          >
                            {tx.status === 'paused' ? (
                              <Play className="h-3 w-3" />
                            ) : (
                              <Pause className="h-3 w-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onCancelTransfer(tx.id)}
                            className="rounded-md border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Cancel transfer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </>
                      )}

                    {tx.status === 'completed' && tx.downloadUrl && (
                      <a
                        href={tx.downloadUrl}
                        download={tx.fileName}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        <Download className="h-3 w-3" />
                        <span>Save</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full transition-all duration-150 ${
                        tx.status === 'completed'
                          ? 'bg-emerald-600'
                          : tx.status === 'cancelled' || tx.status === 'failed'
                            ? 'bg-red-500'
                            : tx.status === 'paused'
                              ? 'bg-amber-500'
                              : 'bg-blue-600'
                      }`}
                      style={{width: `${tx.progress}%`}}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums w-9 text-right">
                    {tx.status === 'cancelled' ? 'Stop' : `${tx.progress}%`}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
