export type PlatformType = 'macos' | 'windows' | 'android' | 'ios' | 'linux' | 'unknown';

export type AccessLevel = 'full' | 'readonly' | 'blocked';

export interface DevicePeer {
  id: string;
  userName: string;
  deviceName: string;
  platform: PlatformType;
  browser: string;
  ipLabel: string;
  networkGroup: string;
  joinedAt: number;
  lastSeen: number;
  isScreenSharing: boolean;
  screenShareMode: 'screen' | 'camera' | null;
  screenShareAllowControl: boolean;
  isInCall: boolean;
  wakeLockActive: boolean;
}

export interface ChatAttachment {
  transferId: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  downloadUrl?: string;
  permission?: 'full' | 'readonly';
}

export interface ChatMessage {
  id: string;
  fromId: string;
  fromUserName: string;
  fromDeviceName: string;
  toId: string; // 'all' or specific peerId
  text: string;
  timestamp: number;
  attachment?: ChatAttachment;
}

export type TransferStatus =
  | 'pending'
  | 'transferring'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface FileTransferItem {
  id: string;
  direction: 'send' | 'receive';
  fromId: string;
  fromUserName: string;
  toIds: string[] | 'all';
  fileName: string;
  fileSize: number;
  fileType: string;
  permission: 'full' | 'readonly';
  status: TransferStatus;
  progress: number; // 0..100
  transferredBytes: number;
  speedBps: number;
  startedAt: number;
  completedAt?: number;
  downloadUrl?: string;
  error?: string;
}

export interface SyncFileEntry {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  ownerId: string;
  ownerUserName: string;
  ownerDeviceName: string;
  updatedAt: number;
  version: number;
  checksum: string;
  accessPolicy: 'everyone' | 'selected';
  allowedPeerIds: string[];
  readOnly: boolean;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  duration: number; // seconds
  sourceType: 'builtin' | 'uploaded';
  presetKey?: 'midnight-pulse' | 'solar-drift' | 'glass-horizon';
  uploadedBy?: string;
  url?: string;
}

export interface MusicSyncState {
  currentTrackId: string | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAtServerMs: number;
  hostId: string | null;
  hostName: string | null;
  tracks: MusicTrack[];
}

export interface RemotePointerEvent {
  fromId: string;
  fromUserName: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  kind: 'move' | 'click' | 'clipboard';
  text?: string;
  timestamp: number;
}

export interface IncomingCallInfo {
  callId: string;
  fromId: string;
  fromUserName: string;
  fromDeviceName: string;
  startedAt: number;
}

export interface ActiveCallState {
  callId: string;
  peerId: string;
  peerUserName: string;
  peerDeviceName: string;
  status: 'dialing' | 'connected';
  startedAt: number;
  muted: boolean;
}

export type ActiveTab =
  | 'devices'
  | 'messenger'
  | 'screen'
  | 'voice'
  | 'music'
  | 'sync'
  | 'settings';
