import React, {useRef, useState} from 'react';
import {
  CheckSquare,
  Download,
  FolderUp,
  Lock,
  LockOpen,
  Search,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type {DevicePeer, SyncFileEntry} from '../types';
import {formatBytes, formatClockTime} from '../lib/deviceDetect';

interface FileSyncViewProps {
  selfId: string;
  peers: DevicePeer[];
  syncFiles: SyncFileEntry[];
  onUploadFiles: (
    files: File[],
    opts: {accessPolicy: 'everyone' | 'selected'; allowedPeerIds: string[]; readOnly: boolean}
  ) => Promise<void>;
  onDeleteFile: (fileId: string) => Promise<void>;
  onUpdateFilePolicy: (
    fileId: string,
    opts: {accessPolicy?: 'everyone' | 'selected'; allowedPeerIds?: string[]; readOnly?: boolean}
  ) => void;
  getDownloadUrl: (fileId: string) => string;
}

export const FileSyncView: React.FC<FileSyncViewProps> = ({
  selfId,
  peers,
  syncFiles,
  onUploadFiles,
  onDeleteFile,
  onUpdateFilePolicy,
  getDownloadUrl,
}) => {
  const [search, setSearch] = useState('');
  const [accessPolicy, setAccessPolicy] = useState<'everyone' | 'selected'>('everyone');
  const [selectedPeers, setSelectedPeers] = useState<string[]>([]);
  const [readOnly, setReadOnly] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const otherPeers = peers.filter((p) => p.id !== selfId);

  const filteredFiles = syncFiles.filter((f) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      f.name.toLowerCase().includes(q) ||
      f.ownerUserName.toLowerCase().includes(q) ||
      f.checksum.toLowerCase().includes(q)
    );
  });

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      await onUploadFiles(Array.from(fileList), {
        accessPolicy,
        allowedPeerIds: selectedPeers,
        readOnly,
      });
    } finally {
      setUploading(false);
    }
  };

  const togglePeer = (id: string) => {
    setSelectedPeers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSyncAll = () => {
    filteredFiles.forEach((f, idx) => {
      window.setTimeout(() => {
        const a = document.createElement('a');
        a.href = getDownloadUrl(f.id);
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }, idx * 250);
    });
  };

  const totalSyncBytes = syncFiles.reduce((acc, f) => acc + f.size, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Upload & Sharing Policy Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Live LAN File Sync Vault
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Shared folders & files stay synchronized across authorized devices with version tracking and Read-Only locks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                handleUpload(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              webkitdirectory=""
              multiple
              className="hidden"
              onChange={(e) => {
                handleUpload(e.target.files);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Syncing...' : 'Add Files'}</span>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <FolderUp className="h-3.5 w-3.5" />
              <span>Sync Folder</span>
            </button>
          </div>
        </div>

        {/* Access Policy for New Uploads */}
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">Share Visibility:</span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setAccessPolicy('everyone')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  accessPolicy === 'everyone'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Everyone Allowed
              </button>
              <button
                type="button"
                onClick={() => setAccessPolicy('selected')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  accessPolicy === 'selected'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Specific Devices
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={readOnly}
              onChange={(e) => setReadOnly(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>Mark uploaded files as Read-Only (prevent overwrites/deletes by others)</span>
          </label>
        </div>

        {accessPolicy === 'selected' && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <span className="text-xs font-medium text-slate-600 mr-1">Allowed peers:</span>
            {otherPeers.length === 0 ? (
              <span className="text-xs text-slate-500">No other devices currently online.</span>
            ) : (
              otherPeers.map((peer) => {
                const active = selectedPeers.includes(peer.id);
                return (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => togglePeer(peer.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {active ? (
                      <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>{peer.userName}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Synced Files Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-display text-sm font-semibold text-slate-900">
              Synchronized Files
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{syncFiles.length} items</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBytes(totalSyncBytes)}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter synced files..."
                className="w-48 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {filteredFiles.length > 0 && (
              <button
                type="button"
                onClick={handleSyncAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Sync All</span>
              </button>
            )}
          </div>
        </div>

        {filteredFiles.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">Your LAN Sync Vault is empty</p>
            <p className="mt-1 text-xs text-slate-500">
              Add files or select a local folder above. Every allowed device on your Wi-Fi sees updates instantly.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="px-5 py-3 font-medium">File Name</th>
                  <th className="px-4 py-3 font-medium">Owner</th>
                  <th className="px-4 py-3 font-medium">Access</th>
                  <th className="px-4 py-3 font-medium">Version / SHA</th>
                  <th className="px-4 py-3 font-medium text-right">Size</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredFiles.map((file) => {
                  const isOwner = file.ownerId === selfId;
                  return (
                    <tr key={file.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">{file.name}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                          Updated {formatClockTime(file.updatedAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        <div className="font-medium text-slate-800">{file.ownerUserName}</div>
                        <div className="text-[11px] text-slate-400">{file.ownerDeviceName}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-slate-700">
                          {file.readOnly ? 'Read-Only' : 'Read & Write'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {file.accessPolicy === 'everyone'
                            ? 'All allowed peers'
                            : `${file.allowedPeerIds.length} selected peers`}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-slate-600 tabular-nums">
                        v{file.version} · {file.checksum}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-700 tabular-nums">
                        {formatBytes(file.size)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <a
                            href={getDownloadUrl(file.id)}
                            download={file.name}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Save</span>
                          </a>

                          {isOwner && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateFilePolicy(file.id, {readOnly: !file.readOnly})
                              }
                              title={file.readOnly ? 'Unlock for Read & Write' : 'Lock as Read-Only'}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              {file.readOnly ? (
                                <Lock className="h-3.5 w-3.5 text-amber-700" />
                              ) : (
                                <LockOpen className="h-3.5 w-3.5 text-emerald-700" />
                              )}
                            </button>
                          )}

                          {(isOwner || !file.readOnly) && (
                            <button
                              type="button"
                              onClick={() => onDeleteFile(file.id)}
                              title="Delete synced file"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
