import express from 'express';
import http from 'http';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import {WebSocketServer, WebSocket} from 'ws';
import {createServer as createViteServer} from 'vite';
import type {
  AccessLevel,
  ChatMessage,
  DevicePeer,
  MusicSyncState,
  MusicTrack,
  PlatformType,
  SyncFileEntry,
} from './src/types.ts';

interface PeerClient {
  ws: WebSocket;
  peer: DevicePeer;
  roomId: string;
  defaultAccess: AccessLevel;
  peerPermissions: Record<string, AccessLevel>;
  isAlive: boolean;
}

interface StoredBinaryFile {
  entry: SyncFileEntry;
  buffer: Buffer;
}

interface StoredMusicAudio {
  track: MusicTrack;
  buffer: Buffer;
  mimeType: string;
}

interface NetworkRoom {
  id: string;
  clients: Map<string, PeerClient>;
  messages: ChatMessage[];
  syncFiles: Map<string, StoredBinaryFile>;
  musicTracks: Map<string, StoredMusicAudio>;
  musicState: MusicSyncState;
}

const DEFAULT_BUILTIN_TRACKS: MusicTrack[] = [
  {
    id: 'builtin-midnight-pulse',
    title: 'Midnight Pulse (LAN Studio Synth)',
    artist: 'MeshDrop Audio Engine',
    duration: 180,
    sourceType: 'builtin',
    presetKey: 'midnight-pulse',
  },
  {
    id: 'builtin-solar-drift',
    title: 'Solar Drift (Warm Ambient Chord)',
    artist: 'MeshDrop Audio Engine',
    duration: 210,
    sourceType: 'builtin',
    presetKey: 'solar-drift',
  },
  {
    id: 'builtin-glass-horizon',
    title: 'Glass Horizon (Minimal Lo-Fi Arp)',
    artist: 'MeshDrop Audio Engine',
    duration: 195,
    sourceType: 'builtin',
    presetKey: 'glass-horizon',
  },
];

const rooms = new Map<string, NetworkRoom>();

function extractClientIp(req: http.IncomingMessage): string {
  const xff = req.headers['x-forwarded-for'];
  let raw = '';
  if (typeof xff === 'string' && xff.trim().length > 0) {
    raw = xff.split(',')[0].trim();
  } else if (Array.isArray(xff) && xff.length > 0) {
    raw = xff[0].trim();
  } else {
    raw = req.socket.remoteAddress || '127.0.0.1';
  }
  if (raw.startsWith('::ffff:')) {
    raw = raw.slice(7);
  }
  if (raw === '::1') {
    return '127.0.0.1';
  }
  return raw;
}

function getLocalLanIp(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    const group = nets[name];
    if (!group) continue;
    for (const net of group) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function deriveAutoRoomId(ip: string): string {
  // Group devices sharing the same public ISP IP or local /24 LAN subnet automatically
  let groupKey = ip;
  if (
    ip.startsWith('192.168.') ||
    ip.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  ) {
    const parts = ip.split('.');
    if (parts.length === 4) {
      groupKey = `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    }
  }
  const hash = crypto.createHash('sha256').update(groupKey).digest('hex').slice(0, 8).toUpperCase();
  return `LAN-${hash}`;
}

function sanitizeRoomId(input: string | undefined, fallback: string): string {
  if (!input || !input.trim()) return fallback;
  const cleaned = input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  return cleaned || fallback;
}

function getOrCreateRoom(roomId: string): NetworkRoom {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      id: roomId,
      clients: new Map(),
      messages: [],
      syncFiles: new Map(),
      musicTracks: new Map(),
      musicState: {
        currentTrackId: DEFAULT_BUILTIN_TRACKS[0].id,
        isPlaying: false,
        positionSec: 0,
        updatedAtServerMs: Date.now(),
        hostId: null,
        hostName: null,
        tracks: [...DEFAULT_BUILTIN_TRACKS],
      },
    };
    rooms.set(roomId, room);
  }
  return room;
}

function getEffectiveAccess(owner: PeerClient, requesterId: string): AccessLevel {
  if (owner.peer.id === requesterId) return 'full';
  return owner.peerPermissions[requesterId] ?? owner.defaultAccess ?? 'full';
}

function safeSend(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: NetworkRoom, payload: unknown, excludePeerId?: string) {
  for (const [peerId, client] of room.clients.entries()) {
    if (excludePeerId && peerId === excludePeerId) continue;
    safeSend(client.ws, payload);
  }
}

function getVisibleSyncFiles(room: NetworkRoom, viewerId: string): SyncFileEntry[] {
  const result: SyncFileEntry[] = [];
  for (const {entry} of room.syncFiles.values()) {
    if (entry.ownerId === viewerId) {
      result.push(entry);
      continue;
    }
    const ownerClient = room.clients.get(entry.ownerId);
    if (ownerClient) {
      const access = getEffectiveAccess(ownerClient, viewerId);
      if (access === 'blocked') continue;
    }
    if (entry.accessPolicy === 'selected' && !entry.allowedPeerIds.includes(viewerId)) {
      continue;
    }
    result.push(entry);
  }
  return result.sort((a, b) => b.updatedAt - a.updatedAt);
}

function broadcastSyncLists(room: NetworkRoom) {
  for (const [peerId, client] of room.clients.entries()) {
    safeSend(client.ws, {
      type: 'sync:list',
      files: getVisibleSyncFiles(room, peerId),
    });
  }
}

function broadcastPeers(room: NetworkRoom) {
  const peerList = Array.from(room.clients.values()).map((c) => c.peer);
  broadcastRoom(room, {
    type: 'peers:update',
    peers: peerList,
    roomId: room.id,
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({limit: '10mb'}));

  const server = http.createServer(app);
  const wss = new WebSocketServer({server, path: '/ws', maxPayload: 25 * 1024 * 1024});

  // Network info endpoint for auto-discovery & clock sync
  app.get('/api/network-info', (req, res) => {
    const clientIp = extractClientIp(req);
    const autoRoomId = deriveAutoRoomId(clientIp);
    const localLanIp = getLocalLanIp();
    res.json({
      clientIp,
      localLanIp,
      autoRoomId,
      serverTimeMs: Date.now(),
    });
  });

  // Upload file into Live File Sync Vault (binary stream up to 50MB)
  app.post(
    '/api/sync/upload',
    express.raw({type: '*/*', limit: '50mb'}),
    (req, res) => {
      try {
        const roomId = sanitizeRoomId(String(req.headers['x-room-id'] || ''), '');
        const peerId = String(req.headers['x-peer-id'] || '');
        const fileName = decodeURIComponent(String(req.headers['x-file-name'] || 'untitled.bin'));
        const mimeType = String(req.headers['x-file-type'] || 'application/octet-stream');
        const accessPolicy =
          String(req.headers['x-access-policy'] || 'everyone') === 'selected'
            ? 'selected'
            : 'everyone';
        const readOnly = String(req.headers['x-readonly'] || 'false') === 'true';
        const allowedRaw = String(req.headers['x-allowed-peers'] || '');
        const allowedPeerIds = allowedRaw
          ? allowedRaw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

        if (!roomId || !peerId) {
          res.status(400).json({error: 'Missing roomId or peerId'});
          return;
        }
        const room = getOrCreateRoom(roomId);
        const uploader = room.clients.get(peerId);
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');

        const checksum = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12);

        // Check if updating an existing file with same name
        let existingEntry: StoredBinaryFile | undefined;
        for (const item of room.syncFiles.values()) {
          if (item.entry.name === fileName) {
            existingEntry = item;
            break;
          }
        }

        if (existingEntry && existingEntry.entry.ownerId !== peerId) {
          if (existingEntry.entry.readOnly) {
            res.status(403).json({error: 'This synced file is Read-Only and cannot be overwritten.'});
            return;
          }
          const ownerClient = room.clients.get(existingEntry.entry.ownerId);
          if (ownerClient && getEffectiveAccess(ownerClient, peerId) !== 'full') {
            res.status(403).json({error: 'You do not have write permission to update this file.'});
            return;
          }
        }

        const fileId = existingEntry ? existingEntry.entry.id : crypto.randomUUID();
        const entry: SyncFileEntry = {
          id: fileId,
          name: fileName,
          size: buffer.length,
          mimeType,
          ownerId: peerId,
          ownerUserName: uploader?.peer.userName || 'Network User',
          ownerDeviceName: uploader?.peer.deviceName || 'Device',
          updatedAt: Date.now(),
          version: existingEntry ? existingEntry.entry.version + 1 : 1,
          checksum,
          accessPolicy,
          allowedPeerIds,
          readOnly,
        };

        room.syncFiles.set(fileId, {entry, buffer});
        broadcastSyncLists(room);

        res.json({ok: true, entry});
      } catch (err) {
        console.error('Sync upload error:', err);
        res.status(500).json({error: 'Failed to store synced file'});
      }
    }
  );

  // Download file from Live File Sync Vault
  app.get('/api/sync/download/:roomId/:fileId', (req, res) => {
    const roomId = sanitizeRoomId(req.params.roomId, '');
    const fileId = req.params.fileId;
    const viewerId = String(req.query.peerId || '');
    const room = rooms.get(roomId);
    if (!room) {
      res.status(404).json({error: 'Room not found'});
      return;
    }
    const stored = room.syncFiles.get(fileId);
    if (!stored) {
      res.status(404).json({error: 'File not found'});
      return;
    }

    if (stored.entry.ownerId !== viewerId) {
      const ownerClient = room.clients.get(stored.entry.ownerId);
      if (ownerClient && getEffectiveAccess(ownerClient, viewerId) === 'blocked') {
        res.status(403).json({error: 'Access blocked by file owner'});
        return;
      }
      if (
        stored.entry.accessPolicy === 'selected' &&
        !stored.entry.allowedPeerIds.includes(viewerId)
      ) {
        res.status(403).json({error: 'Not included in file share list'});
        return;
      }
    }

    res.setHeader('Content-Type', stored.entry.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(stored.entry.name)}"`
    );
    res.setHeader('Content-Length', String(stored.buffer.length));
    res.send(stored.buffer);
  });

  // Update sync file permissions or delete
  app.delete('/api/sync/:roomId/:fileId', (req, res) => {
    const roomId = sanitizeRoomId(req.params.roomId, '');
    const fileId = req.params.fileId;
    const peerId = String(req.query.peerId || '');
    const room = rooms.get(roomId);
    if (!room) {
      res.status(404).json({error: 'Room not found'});
      return;
    }
    const stored = room.syncFiles.get(fileId);
    if (!stored) {
      res.status(404).json({error: 'File not found'});
      return;
    }
    if (stored.entry.ownerId !== peerId) {
      if (stored.entry.readOnly) {
        res.status(403).json({error: 'Read-only file can only be removed by its owner.'});
        return;
      }
      const ownerClient = room.clients.get(stored.entry.ownerId);
      if (ownerClient && getEffectiveAccess(ownerClient, peerId) !== 'full') {
        res.status(403).json({error: 'Write permission required to delete this file.'});
        return;
      }
    }

    room.syncFiles.delete(fileId);
    broadcastSyncLists(room);
    res.json({ok: true});
  });

  // Upload real audio track to LAN Music Sync player
  app.post(
    '/api/music/upload',
    express.raw({type: '*/*', limit: '35mb'}),
    (req, res) => {
      try {
        const roomId = sanitizeRoomId(String(req.headers['x-room-id'] || ''), '');
        const peerId = String(req.headers['x-peer-id'] || '');
        const rawTitle = decodeURIComponent(String(req.headers['x-track-title'] || 'Audio Track'));
        const duration = Number(req.headers['x-track-duration'] || 180) || 180;
        const mimeType = String(req.headers['x-file-type'] || 'audio/mpeg');
        if (!roomId || !peerId) {
          res.status(400).json({error: 'Missing roomId or peerId'});
          return;
        }
        const room = getOrCreateRoom(roomId);
        const uploader = room.clients.get(peerId);
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
        const trackId = `track-${crypto.randomUUID().slice(0, 8)}`;

        const track: MusicTrack = {
          id: trackId,
          title: rawTitle.replace(/\.[^/.]+$/, ''),
          artist: uploader ? `${uploader.peer.userName} (${uploader.peer.deviceName})` : 'LAN Device',
          duration,
          sourceType: 'uploaded',
          uploadedBy: uploader?.peer.userName || 'LAN Device',
          url: `/api/music/stream/${roomId}/${trackId}`,
        };

        room.musicTracks.set(trackId, {track, buffer, mimeType});
        room.musicState.tracks = [
          ...DEFAULT_BUILTIN_TRACKS,
          ...Array.from(room.musicTracks.values()).map((t) => t.track),
        ];

        broadcastRoom(room, {
          type: 'music:state',
          state: room.musicState,
        });

        res.json({ok: true, track});
      } catch (err) {
        console.error('Music upload error:', err);
        res.status(500).json({error: 'Failed to upload audio track'});
      }
    }
  );

  // Stream uploaded audio with HTTP Range support (crucial for iOS Safari / seeking)
  app.get('/api/music/stream/:roomId/:trackId', (req, res) => {
    const roomId = sanitizeRoomId(req.params.roomId, '');
    const trackId = req.params.trackId;
    const room = rooms.get(roomId);
    const stored = room?.musicTracks.get(trackId);
    if (!stored) {
      res.status(404).end();
      return;
    }

    const total = stored.buffer.length;
    const range = req.headers.range;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', stored.mimeType || 'audio/mpeg');

    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
        if (start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        res.send(stored.buffer.subarray(start, end + 1));
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    res.send(stored.buffer);
  });

  // WebSocket Heartbeat interval (keeps Android background connections clean and prunes dead peers)
  const heartbeatInterval = setInterval(() => {
    for (const room of rooms.values()) {
      let changed = false;
      for (const [peerId, client] of room.clients.entries()) {
        if (!client.isAlive) {
          client.ws.terminate();
          room.clients.delete(peerId);
          changed = true;
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
      if (changed) {
        broadcastPeers(room);
      }
    }
  }, 20000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  wss.on('connection', (ws, req) => {
    const clientIp = extractClientIp(req);
    const autoRoomId = deriveAutoRoomId(clientIp);
    let currentClient: PeerClient | null = null;

    ws.on('pong', () => {
      if (currentClient) {
        currentClient.isAlive = true;
        currentClient.peer.lastSeen = Date.now();
      }
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'heartbeat') {
        if (currentClient) {
          currentClient.isAlive = true;
          currentClient.peer.lastSeen = Date.now();
        }
        safeSend(ws, {type: 'heartbeat:ack', serverTimeMs: Date.now()});
        return;
      }

      if (type === 'join') {
        const peerId = String(msg.peerId || crypto.randomUUID());
        const roomId = sanitizeRoomId(
          typeof msg.roomId === 'string' ? msg.roomId : undefined,
          autoRoomId
        );

        // Leave previous room if switching
        if (currentClient) {
          const oldRoom = rooms.get(currentClient.roomId);
          if (oldRoom) {
            oldRoom.clients.delete(currentClient.peer.id);
            broadcastPeers(oldRoom);
          }
        }

        const room = getOrCreateRoom(roomId);
        const peer: DevicePeer = {
          id: peerId,
          userName: String(msg.userName || 'Guest User').slice(0, 40),
          deviceName: String(msg.deviceName || 'Local Device').slice(0, 48),
          platform: (msg.platform as PlatformType) || 'unknown',
          browser: String(msg.browser || 'Web').slice(0, 32),
          ipLabel: clientIp,
          networkGroup: roomId,
          joinedAt: Date.now(),
          lastSeen: Date.now(),
          isScreenSharing: false,
          screenShareMode: null,
          screenShareAllowControl: true,
          isInCall: false,
          wakeLockActive: Boolean(msg.wakeLockActive),
        };

        const defaultAccess: AccessLevel =
          msg.defaultAccess === 'readonly' || msg.defaultAccess === 'blocked'
            ? msg.defaultAccess
            : 'full';
        const peerPermissions =
          msg.peerPermissions && typeof msg.peerPermissions === 'object'
            ? (msg.peerPermissions as Record<string, AccessLevel>)
            : {};

        currentClient = {
          ws,
          peer,
          roomId,
          defaultAccess,
          peerPermissions,
          isAlive: true,
        };

        room.clients.set(peerId, currentClient);

        // Send initial state snapshot to newly joined device
        const visibleMessages = room.messages.filter(
          (m) => m.toId === 'all' || m.toId === peerId || m.fromId === peerId
        );
        safeSend(ws, {
          type: 'init',
          roomId,
          autoRoomId,
          clientIp,
          serverTimeMs: Date.now(),
          selfPeer: peer,
          peers: Array.from(room.clients.values()).map((c) => c.peer),
          messages: visibleMessages,
          syncFiles: getVisibleSyncFiles(room, peerId),
          musicState: room.musicState,
        });

        broadcastPeers(room);
        return;
      }

      if (!currentClient) return;
      const room = rooms.get(currentClient.roomId);
      if (!room) return;
      currentClient.isAlive = true;
      currentClient.peer.lastSeen = Date.now();

      switch (type) {
        case 'profile:update': {
          if (typeof msg.userName === 'string' && msg.userName.trim()) {
            currentClient.peer.userName = msg.userName.trim().slice(0, 40);
          }
          if (typeof msg.deviceName === 'string' && msg.deviceName.trim()) {
            currentClient.peer.deviceName = msg.deviceName.trim().slice(0, 48);
          }
          if (typeof msg.wakeLockActive === 'boolean') {
            currentClient.peer.wakeLockActive = msg.wakeLockActive;
          }
          broadcastPeers(room);
          break;
        }

        case 'permissions:update': {
          if (
            msg.defaultAccess === 'full' ||
            msg.defaultAccess === 'readonly' ||
            msg.defaultAccess === 'blocked'
          ) {
            currentClient.defaultAccess = msg.defaultAccess;
          }
          if (msg.peerPermissions && typeof msg.peerPermissions === 'object') {
            currentClient.peerPermissions = msg.peerPermissions as Record<string, AccessLevel>;
          }
          // Refresh visible sync files for all peers because access changed
          broadcastSyncLists(room);
          break;
        }

        case 'chat:send': {
          const toId = String(msg.toId || 'all');
          const text = String(msg.text || '').slice(0, 4000);
          const id = String(msg.id || crypto.randomUUID());
          const attachment = msg.attachment as ChatMessage['attachment'];

          if (!text.trim() && !attachment) return;

          const chatMsg: ChatMessage = {
            id,
            fromId: currentClient.peer.id,
            fromUserName: currentClient.peer.userName,
            fromDeviceName: currentClient.peer.deviceName,
            toId,
            text,
            timestamp: Date.now(),
            attachment,
          };

          if (toId === 'all') {
            room.messages.push(chatMsg);
            if (room.messages.length > 200) room.messages.shift();
            for (const [targetId, targetClient] of room.clients.entries()) {
              if (targetId === currentClient.peer.id) {
                safeSend(targetClient.ws, {type: 'chat:message', message: chatMsg});
                continue;
              }
              if (getEffectiveAccess(targetClient, currentClient.peer.id) === 'blocked') continue;
              if (getEffectiveAccess(currentClient, targetId) === 'blocked') continue;
              safeSend(targetClient.ws, {type: 'chat:message', message: chatMsg});
            }
          } else {
            const target = room.clients.get(toId);
            if (!target) {
              safeSend(ws, {type: 'notice', level: 'error', text: 'Target device is offline.'});
              return;
            }
            if (getEffectiveAccess(target, currentClient.peer.id) === 'blocked') {
              safeSend(ws, {
                type: 'notice',
                level: 'error',
                text: `${target.peer.userName} has restricted sharing from your device.`,
              });
              return;
            }
            room.messages.push(chatMsg);
            if (room.messages.length > 200) room.messages.shift();
            safeSend(ws, {type: 'chat:message', message: chatMsg});
            safeSend(target.ws, {type: 'chat:message', message: chatMsg});
          }
          break;
        }

        case 'file:offer':
        case 'file:chunk':
        case 'file:complete':
        case 'file:cancel':
        case 'file:resume-request': {
          const toIds = msg.toIds;
          const targets: PeerClient[] = [];
          if (toIds === 'all') {
            for (const [pid, client] of room.clients.entries()) {
              if (pid === currentClient.peer.id) continue;
              if (getEffectiveAccess(currentClient, pid) === 'blocked') continue;
              if (getEffectiveAccess(client, currentClient.peer.id) === 'blocked') continue;
              targets.push(client);
            }
          } else if (Array.isArray(toIds)) {
            for (const pid of toIds) {
              const target = room.clients.get(String(pid));
              if (!target || target.peer.id === currentClient.peer.id) continue;
              if (getEffectiveAccess(target, currentClient.peer.id) === 'blocked') {
                if (type === 'file:offer') {
                  safeSend(ws, {
                    type: 'notice',
                    level: 'error',
                    text: `${target.peer.userName} blocked incoming transfers from your device.`,
                  });
                }
                continue;
              }
              targets.push(target);
            }
          } else if (typeof msg.toId === 'string') {
            const target = room.clients.get(msg.toId);
            if (target) targets.push(target);
          }

          for (const target of targets) {
            // Respect sender's read-only permission towards this target
            const senderAccessForTarget = getEffectiveAccess(currentClient, target.peer.id);
            const effectivePermission =
              senderAccessForTarget === 'readonly' || msg.permission === 'readonly'
                ? 'readonly'
                : 'full';
            safeSend(target.ws, {
              ...msg,
              fromId: currentClient.peer.id,
              fromUserName: currentClient.peer.userName,
              fromDeviceName: currentClient.peer.deviceName,
              permission: effectivePermission,
            });
          }
          break;
        }

        // Screen sharing & mirroring state + WebRTC signaling
        case 'screen:status': {
          currentClient.peer.isScreenSharing = Boolean(msg.isScreenSharing);
          currentClient.peer.screenShareMode =
            msg.mode === 'screen' || msg.mode === 'camera' ? msg.mode : null;
          currentClient.peer.screenShareAllowControl = msg.allowControl !== false;
          broadcastPeers(room);
          break;
        }

        case 'screen:request-view': {
          const host = room.clients.get(String(msg.hostId || ''));
          if (!host) return;
          const access = getEffectiveAccess(host, currentClient.peer.id);
          if (access === 'blocked') {
            safeSend(ws, {
              type: 'notice',
              level: 'error',
              text: `${host.peer.userName} has blocked screen viewing for your device.`,
            });
            return;
          }
          safeSend(host.ws, {
            type: 'screen:viewer-joined',
            viewerId: currentClient.peer.id,
            viewerUserName: currentClient.peer.userName,
            viewerDeviceName: currentClient.peer.deviceName,
            viewerAccess: access,
          });
          break;
        }

        case 'screen:remote-input': {
          const host = room.clients.get(String(msg.hostId || ''));
          if (!host) return;
          const access = getEffectiveAccess(host, currentClient.peer.id);
          if (access !== 'full' || !host.peer.screenShareAllowControl) {
            safeSend(ws, {
              type: 'notice',
              level: 'info',
              text: 'View-only mode: host has set your device to Read-Only.',
            });
            return;
          }
          safeSend(host.ws, {
            type: 'screen:remote-input',
            event: {
              fromId: currentClient.peer.id,
              fromUserName: currentClient.peer.userName,
              x: Number(msg.x || 0),
              y: Number(msg.y || 0),
              kind: msg.kind === 'click' || msg.kind === 'clipboard' ? msg.kind : 'move',
              text: typeof msg.text === 'string' ? msg.text.slice(0, 2000) : undefined,
              timestamp: Date.now(),
            },
          });
          break;
        }

        // Voice Call signaling
        case 'call:ring': {
          const target = room.clients.get(String(msg.toId || ''));
          if (!target) {
            safeSend(ws, {type: 'notice', level: 'error', text: 'Device is offline.'});
            return;
          }
          if (getEffectiveAccess(target, currentClient.peer.id) === 'blocked') {
            safeSend(ws, {
              type: 'notice',
              level: 'error',
              text: `${target.peer.userName} is not accepting calls from your device.`,
            });
            return;
          }
          safeSend(target.ws, {
            type: 'call:ring',
            callId: String(msg.callId || crypto.randomUUID()),
            fromId: currentClient.peer.id,
            fromUserName: currentClient.peer.userName,
            fromDeviceName: currentClient.peer.deviceName,
          });
          break;
        }

        case 'call:accept':
        case 'call:decline':
        case 'call:hangup': {
          const target = room.clients.get(String(msg.toId || ''));
          if (type === 'call:accept') {
            currentClient.peer.isInCall = true;
            if (target) target.peer.isInCall = true;
            broadcastPeers(room);
          } else if (type === 'call:hangup') {
            currentClient.peer.isInCall = false;
            if (target) target.peer.isInCall = false;
            broadcastPeers(room);
          }
          if (target) {
            safeSend(target.ws, {
              ...msg,
              fromId: currentClient.peer.id,
              fromUserName: currentClient.peer.userName,
            });
          }
          break;
        }

        case 'webrtc:signal': {
          const target = room.clients.get(String(msg.toId || ''));
          if (!target) return;
          if (getEffectiveAccess(target, currentClient.peer.id) === 'blocked') return;
          safeSend(target.ws, {
            type: 'webrtc:signal',
            fromId: currentClient.peer.id,
            channel: msg.channel, // 'voice' | 'screen'
            signal: msg.signal,
          });
          break;
        }

        // Synced Music Playback control
        case 'music:control': {
          const action = String(msg.action || '');
          const now = Date.now();
          if (action === 'select' && typeof msg.trackId === 'string') {
            room.musicState.currentTrackId = msg.trackId;
            room.musicState.positionSec = 0;
            room.musicState.isPlaying = msg.autoPlay !== false;
            room.musicState.updatedAtServerMs = now;
            room.musicState.hostId = currentClient.peer.id;
            room.musicState.hostName = currentClient.peer.userName;
          } else if (action === 'play') {
            room.musicState.isPlaying = true;
            if (typeof msg.positionSec === 'number') {
              room.musicState.positionSec = Math.max(0, msg.positionSec);
            }
            room.musicState.updatedAtServerMs = now;
            room.musicState.hostId = currentClient.peer.id;
            room.musicState.hostName = currentClient.peer.userName;
          } else if (action === 'pause') {
            if (typeof msg.positionSec === 'number') {
              room.musicState.positionSec = Math.max(0, msg.positionSec);
            }
            room.musicState.isPlaying = false;
            room.musicState.updatedAtServerMs = now;
            room.musicState.hostId = currentClient.peer.id;
            room.musicState.hostName = currentClient.peer.userName;
          } else if (action === 'seek' && typeof msg.positionSec === 'number') {
            room.musicState.positionSec = Math.max(0, msg.positionSec);
            room.musicState.updatedAtServerMs = now;
            room.musicState.hostId = currentClient.peer.id;
            room.musicState.hostName = currentClient.peer.userName;
          }

          broadcastRoom(room, {
            type: 'music:state',
            state: room.musicState,
          });
          break;
        }

        case 'sync:update-policy': {
          const fileId = String(msg.fileId || '');
          const stored = room.syncFiles.get(fileId);
          if (!stored || stored.entry.ownerId !== currentClient.peer.id) return;
          if (msg.accessPolicy === 'everyone' || msg.accessPolicy === 'selected') {
            stored.entry.accessPolicy = msg.accessPolicy;
          }
          if (Array.isArray(msg.allowedPeerIds)) {
            stored.entry.allowedPeerIds = msg.allowedPeerIds.map(String);
          }
          if (typeof msg.readOnly === 'boolean') {
            stored.entry.readOnly = msg.readOnly;
          }
          broadcastSyncLists(room);
          break;
        }
      }
    });

    ws.on('close', () => {
      if (!currentClient) return;
      const room = rooms.get(currentClient.roomId);
      if (room) {
        room.clients.delete(currentClient.peer.id);
        broadcastPeers(room);
        if (room.clients.size === 0 && room.syncFiles.size === 0 && room.musicTracks.size === 0) {
          rooms.delete(room.id);
        }
      }
    });
  });

  // Mount Vite dev middleware or production static assets
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MeshDrop LAN Hub listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MeshDrop server:', err);
  process.exit(1);
});
