import {useCallback, useEffect, useRef, useState} from 'react';
import type {
  AccessLevel,
  ActiveCallState,
  ChatMessage,
  DevicePeer,
  FileTransferItem,
  IncomingCallInfo,
  MusicSyncState,
  RemotePointerEvent,
  SyncFileEntry,
} from '../types';
import {
  detectBrowser,
  detectPlatform,
  getOrCreatePeerId,
  getStoredProfile,
  saveStoredProfile,
} from '../lib/deviceDetect';
import {
  clearPersistedTransfers,
  loadPersistedTransfers,
  persistTransferRecord,
} from '../lib/transferStore';
import {audioEngine} from '../lib/audioEngine';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {urls: 'stun:stun.l.google.com:19302'},
    {urls: 'stun:stun1.l.google.com:19302'},
  ],
};

const CHUNK_SIZE = 192 * 1024; // 192KB chunks for fast, reliable cross-device transfer

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface NoticeToast {
  id: string;
  level: 'info' | 'success' | 'error';
  text: string;
}

interface OutboundTransferControl {
  paused: boolean;
  cancelled: boolean;
}

interface InboundTransferBuffer {
  id: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  fromId: string;
  fromUserName: string;
  permission: 'full' | 'readonly';
  totalChunks: number;
  receivedChunks: (Uint8Array | null)[];
  receivedCount: number;
  receivedBytes: number;
  startedAt: number;
}

export function useMeshNetwork(notifyBackground: (title: string, body: string) => void) {
  const peerIdRef = useRef<string>(getOrCreatePeerId());
  const platformRef = useRef(detectPlatform());
  const browserRef = useRef(detectBrowser());

  const initialProfile = getStoredProfile();
  const [userName, setUserName] = useState(initialProfile.userName);
  const [deviceName, setDeviceName] = useState(initialProfile.deviceName);

  // Check URL ?room= query param for instant QR pairing
  const [customRoomId, setCustomRoomId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') || localStorage.getItem('meshdrop_custom_room') || '';
  });

  const [connectionState, setConnectionState] = useState<
    'connecting' | 'connected' | 'reconnecting'
  >('connecting');
  const [roomId, setRoomId] = useState('');
  const [autoRoomId, setAutoRoomId] = useState('');
  const [clientIp, setClientIp] = useState('');
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState(0);

  const [peers, setPeers] = useState<DevicePeer[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [transfers, setTransfers] = useState<FileTransferItem[]>([]);
  const [syncFiles, setSyncFiles] = useState<SyncFileEntry[]>([]);
  const [musicState, setMusicState] = useState<MusicSyncState>({
    currentTrackId: 'builtin-midnight-pulse',
    isPlaying: false,
    positionSec: 0,
    updatedAtServerMs: Date.now(),
    hostId: null,
    hostName: null,
    tracks: [],
  });
  const [notices, setNotices] = useState<NoticeToast[]>([]);

  // Per-device access control matrix (persisted locally and synced to server)
  const [defaultAccess, setDefaultAccess] = useState<AccessLevel>(() => {
    const saved = localStorage.getItem('meshdrop_default_access');
    return saved === 'readonly' || saved === 'blocked' ? saved : 'full';
  });
  const [peerPermissions, setPeerPermissions] = useState<Record<string, AccessLevel>>(() => {
    try {
      return JSON.parse(localStorage.getItem('meshdrop_peer_permissions') || '{}');
    } catch {
      return {};
    }
  });

  // Screen Share & Mirroring State
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [localShareMode, setLocalShareMode] = useState<'screen' | 'camera' | null>(null);
  const [screenAllowControl, setScreenAllowControl] = useState(true);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(null);
  const [viewingHostId, setViewingHostId] = useState<string | null>(null);
  const [remotePointers, setRemotePointers] = useState<RemotePointerEvent[]>([]);
  const [lastRemoteClipboard, setLastRemoteClipboard] = useState<{
    fromUserName: string;
    text: string;
    timestamp: number;
  } | null>(null);

  // Voice Call State
  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [remoteAudioStream, setRemoteAudioStream] = useState<MediaStream | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  // Refs for socket, transfers, and WebRTC connections
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const outboundControlsRef = useRef<Map<string, OutboundTransferControl>>(new Map());
  const inboundBuffersRef = useRef<Map<string, InboundTransferBuffer>>(new Map());

  // Screen WebRTC refs
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const hostScreenPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerScreenPcRef = useRef<RTCPeerConnection | null>(null);

  // Voice WebRTC refs
  const voicePcRef = useRef<RTCPeerConnection | null>(null);
  const localAudioStreamRef = useRef<MediaStream | null>(null);
  const micAnalyserTimerRef = useRef<number | null>(null);
  const activeCallRef = useRef<ActiveCallState | null>(null);

  // Keep latest profile/permissions in refs for reconnects
  const profileRef = useRef({userName, deviceName, defaultAccess, peerPermissions, customRoomId});
  useEffect(() => {
    profileRef.current = {userName, deviceName, defaultAccess, peerPermissions, customRoomId};
  }, [userName, deviceName, defaultAccess, peerPermissions, customRoomId]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const pushNotice = useCallback((level: NoticeToast['level'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setNotices((prev) => [{id, level, text}, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setNotices((prev) => prev.filter((n) => n.id !== id));
    }, 4500);
  }, []);

  const dismissNotice = useCallback((id: string) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  // Load transfer history from IndexedDB
  useEffect(() => {
    loadPersistedTransfers().then((saved) => {
      if (saved.length > 0) {
        setTransfers((prev) => (prev.length > 0 ? prev : saved));
      }
    });
  }, []);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  // Cleanup Voice WebRTC
  const cleanupVoiceCall = useCallback(() => {
    if (micAnalyserTimerRef.current) {
      clearInterval(micAnalyserTimerRef.current);
      micAnalyserTimerRef.current = null;
    }
    if (voicePcRef.current) {
      voicePcRef.current.close();
      voicePcRef.current = null;
    }
    if (localAudioStreamRef.current) {
      localAudioStreamRef.current.getTracks().forEach((t) => t.stop());
      localAudioStreamRef.current = null;
    }
    setRemoteAudioStream(null);
    setActiveCall(null);
    setMicLevel(0);
    audioEngine.stopRingtone();
  }, []);

  const startMicMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      if (micAnalyserTimerRef.current) clearInterval(micAnalyserTimerRef.current);
      micAnalyserTimerRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
      }, 90);
    } catch {
      // Ignore if AudioContext unavailable
    }
  }, []);

  const createVoicePeerConnection = useCallback(
    (remotePeerId: string) => {
      if (voicePcRef.current) {
        voicePcRef.current.close();
      }
      const pc = new RTCPeerConnection(RTC_CONFIG);
      voicePcRef.current = pc;

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWs({
            type: 'webrtc:signal',
            toId: remotePeerId,
            channel: 'voice',
            signal: {type: 'ice', candidate: e.candidate},
          });
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0];
        if (stream) {
          setRemoteAudioStream(stream);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setActiveCall((prev) => (prev ? {...prev, status: 'connected'} : prev));
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          cleanupVoiceCall();
        }
      };

      if (localAudioStreamRef.current) {
        localAudioStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localAudioStreamRef.current!);
        });
      }

      return pc;
    },
    [sendWs, cleanupVoiceCall]
  );

  // Cleanup Viewer Screen PC
  const stopViewingScreen = useCallback(() => {
    if (viewerScreenPcRef.current) {
      viewerScreenPcRef.current.close();
      viewerScreenPcRef.current = null;
    }
    setRemoteScreenStream(null);
    setViewingHostId(null);
  }, []);

  // Stop hosting screen share
  const stopScreenShare = useCallback(() => {
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
    }
    for (const pc of hostScreenPcsRef.current.values()) {
      pc.close();
    }
    hostScreenPcsRef.current.clear();
    setLocalScreenStream(null);
    setLocalShareMode(null);
    sendWs({type: 'screen:status', isScreenSharing: false, mode: null});
  }, [sendWs]);

  // Handle incoming WebRTC signaling (both 'voice' and 'screen')
  const handleWebRtcSignal = useCallback(
    async (
      fromId: string,
      channel: 'voice' | 'screen',
      signal: {type: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit}
    ) => {
      try {
        if (channel === 'voice') {
          let pc = voicePcRef.current;
          if (signal.type === 'offer' && signal.sdp) {
            if (!pc) pc = createVoicePeerConnection(fromId);
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'webrtc:signal',
              toId: fromId,
              channel: 'voice',
              signal: {type: 'answer', sdp: answer},
            });
          } else if (signal.type === 'answer' && signal.sdp && pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          } else if (signal.type === 'ice' && signal.candidate && pc) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          }
        } else if (channel === 'screen') {
          if (signal.type === 'offer' && signal.sdp) {
            // Viewer receiving host's screen offer
            if (viewerScreenPcRef.current) viewerScreenPcRef.current.close();
            const pc = new RTCPeerConnection(RTC_CONFIG);
            viewerScreenPcRef.current = pc;
            pc.onicecandidate = (e) => {
              if (e.candidate) {
                sendWs({
                  type: 'webrtc:signal',
                  toId: fromId,
                  channel: 'screen',
                  signal: {type: 'ice', candidate: e.candidate},
                });
              }
            };
            pc.ontrack = (e) => {
              if (e.streams[0]) {
                setRemoteScreenStream(e.streams[0]);
              }
            };
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
                stopViewingScreen();
              }
            };
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'webrtc:signal',
              toId: fromId,
              channel: 'screen',
              signal: {type: 'answer', sdp: answer},
            });
          } else if (signal.type === 'answer' && signal.sdp) {
            const pc = hostScreenPcsRef.current.get(fromId);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            }
          } else if (signal.type === 'ice' && signal.candidate) {
            const hostPc = hostScreenPcsRef.current.get(fromId);
            if (hostPc) {
              await hostPc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } else if (viewerScreenPcRef.current) {
              await viewerScreenPcRef.current.addIceCandidate(
                new RTCIceCandidate(signal.candidate)
              );
            }
          }
        }
      } catch (err) {
        console.error('WebRTC signal error:', err);
      }
    },
    [createVoicePeerConnection, sendWs, stopViewingScreen]
  );

  // Connect WebSocket with auto-reconnect
  useEffect(() => {
    let closedByUnmount = false;
    let attempt = 0;

    const connect = () => {
      if (closedByUnmount) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      setConnectionState(attempt === 0 ? 'connecting' : 'reconnecting');

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setConnectionState('connected');
        const prof = profileRef.current;
        ws.send(
          JSON.stringify({
            type: 'join',
            peerId: peerIdRef.current,
            userName: prof.userName,
            deviceName: prof.deviceName,
            platform: platformRef.current,
            browser: browserRef.current,
            roomId: prof.customRoomId || undefined,
            defaultAccess: prof.defaultAccess,
            peerPermissions: prof.peerPermissions,
          })
        );

        if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({type: 'heartbeat', clientTimeMs: Date.now()}));
          }
        }, 12000);
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        const type = String(msg.type || '');

        switch (type) {
          case 'heartbeat:ack': {
            if (typeof msg.serverTimeMs === 'number') {
              setServerTimeOffsetMs(msg.serverTimeMs - Date.now());
            }
            break;
          }

          case 'init': {
            setRoomId(String(msg.roomId || ''));
            setAutoRoomId(String(msg.autoRoomId || ''));
            setClientIp(String(msg.clientIp || ''));
            if (typeof msg.serverTimeMs === 'number') {
              setServerTimeOffsetMs(msg.serverTimeMs - Date.now());
            }
            if (Array.isArray(msg.peers)) setPeers(msg.peers as DevicePeer[]);
            if (Array.isArray(msg.messages)) setMessages(msg.messages as ChatMessage[]);
            if (Array.isArray(msg.syncFiles)) setSyncFiles(msg.syncFiles as SyncFileEntry[]);
            if (msg.musicState) setMusicState(msg.musicState as MusicSyncState);
            break;
          }

          case 'peers:update': {
            if (Array.isArray(msg.peers)) {
              const updated = msg.peers as DevicePeer[];
              setPeers(updated);
              // If the host we were viewing stopped sharing, close viewer
              setViewingHostId((currHostId) => {
                if (!currHostId) return null;
                const host = updated.find((p) => p.id === currHostId);
                if (!host || !host.isScreenSharing) {
                  if (viewerScreenPcRef.current) {
                    viewerScreenPcRef.current.close();
                    viewerScreenPcRef.current = null;
                  }
                  setRemoteScreenStream(null);
                  return null;
                }
                return currHostId;
              });
            }
            break;
          }

          case 'notice': {
            const level =
              msg.level === 'error' || msg.level === 'success' ? msg.level : 'info';
            pushNotice(level, String(msg.text || ''));
            break;
          }

          case 'chat:message': {
            const incoming = msg.message as ChatMessage;
            if (!incoming) break;
            setMessages((prev) => {
              if (prev.some((m) => m.id === incoming.id)) return prev;
              return [...prev, incoming];
            });
            if (incoming.fromId !== peerIdRef.current) {
              notifyBackground(
                `${incoming.fromUserName} (${incoming.fromDeviceName})`,
                incoming.text || `Shared ${incoming.attachment?.fileName || 'a file'}`
              );
            }
            break;
          }

          case 'file:offer': {
            const transferId = String(msg.transferId || '');
            const fileName = String(msg.fileName || 'file.bin');
            const fileSize = Number(msg.fileSize || 0);
            const fileType = String(msg.fileType || 'application/octet-stream');
            const totalChunks = Number(msg.totalChunks || 1);
            const fromId = String(msg.fromId || '');
            const fromUserName = String(msg.fromUserName || 'Peer');
            const permission = msg.permission === 'readonly' ? 'readonly' : 'full';

            inboundBuffersRef.current.set(transferId, {
              id: transferId,
              fileName,
              fileSize,
              fileType,
              fromId,
              fromUserName,
              permission,
              totalChunks,
              receivedChunks: new Array(totalChunks).fill(null),
              receivedCount: 0,
              receivedBytes: 0,
              startedAt: Date.now(),
            });

            const item: FileTransferItem = {
              id: transferId,
              direction: 'receive',
              fromId,
              fromUserName,
              toIds: [peerIdRef.current],
              fileName,
              fileSize,
              fileType,
              permission,
              status: 'transferring',
              progress: 0,
              transferredBytes: 0,
              speedBps: 0,
              startedAt: Date.now(),
            };
            setTransfers((prev) => [item, ...prev.filter((t) => t.id !== transferId)]);
            pushNotice('info', `Receiving ${fileName} from ${fromUserName}`);
            break;
          }

          case 'file:chunk': {
            const transferId = String(msg.transferId || '');
            const chunkIndex = Number(msg.chunkIndex || 0);
            const data = String(msg.data || '');
            const buf = inboundBuffersRef.current.get(transferId);
            if (!buf) break;
            if (!buf.receivedChunks[chunkIndex]) {
              const bytes = base64ToUint8Array(data);
              buf.receivedChunks[chunkIndex] = bytes;
              buf.receivedCount += 1;
              buf.receivedBytes += bytes.byteLength;
            }
            const elapsedSec = Math.max(0.1, (Date.now() - buf.startedAt) / 1000);
            const speedBps = buf.receivedBytes / elapsedSec;
            const progress = Math.min(
              99,
              Math.round((buf.receivedCount / Math.max(1, buf.totalChunks)) * 100)
            );
            setTransfers((prev) =>
              prev.map((t) =>
                t.id === transferId
                  ? {
                      ...t,
                      status: 'transferring',
                      progress,
                      transferredBytes: buf.receivedBytes,
                      speedBps,
                    }
                  : t
              )
            );
            break;
          }

          case 'file:complete': {
            const transferId = String(msg.transferId || '');
            const buf = inboundBuffersRef.current.get(transferId);
            if (!buf) break;
            const orderedParts: BlobPart[] = buf.receivedChunks
              .filter((c): c is Uint8Array => c !== null)
              .map((u8) => u8.slice().buffer);
            const blob = new Blob(orderedParts, {type: buf.fileType});
            const downloadUrl = URL.createObjectURL(blob);
            const completedAt = Date.now();
            const elapsedSec = Math.max(0.1, (completedAt - buf.startedAt) / 1000);

            setTransfers((prev) =>
              prev.map((t) => {
                if (t.id !== transferId) return t;
                const finished: FileTransferItem = {
                  ...t,
                  status: 'completed',
                  progress: 100,
                  transferredBytes: buf.fileSize || buf.receivedBytes,
                  speedBps: (buf.fileSize || buf.receivedBytes) / elapsedSec,
                  completedAt,
                  downloadUrl,
                };
                persistTransferRecord(finished);
                return finished;
              })
            );

            // Attach downloadUrl to any matching chat attachment card
            setMessages((prev) =>
              prev.map((m) =>
                m.attachment?.transferId === transferId
                  ? {...m, attachment: {...m.attachment, downloadUrl}}
                  : m
              )
            );

            inboundBuffersRef.current.delete(transferId);
            audioEngine.playChime();
            pushNotice('success', `Received ${buf.fileName} from ${buf.fromUserName}`);
            notifyBackground(
              'File Transfer Complete',
              `${buf.fileName} received from ${buf.fromUserName}`
            );
            break;
          }

          case 'file:cancel': {
            const transferId = String(msg.transferId || '');
            inboundBuffersRef.current.delete(transferId);
            setTransfers((prev) =>
              prev.map((t) => (t.id === transferId ? {...t, status: 'cancelled'} : t))
            );
            break;
          }

          case 'sync:list': {
            if (Array.isArray(msg.files)) {
              setSyncFiles(msg.files as SyncFileEntry[]);
            }
            break;
          }

          case 'music:state': {
            if (msg.state) {
              setMusicState(msg.state as MusicSyncState);
            }
            break;
          }

          case 'screen:viewer-joined': {
            const viewerId = String(msg.viewerId || '');
            const viewerUserName = String(msg.viewerUserName || 'Peer');
            const stream = localScreenStreamRef.current;
            if (!stream || !viewerId) break;
            pushNotice('info', `${viewerUserName} started viewing your mirror`);
            const existingPc = hostScreenPcsRef.current.get(viewerId);
            if (existingPc) existingPc.close();

            const pc = new RTCPeerConnection(RTC_CONFIG);
            hostScreenPcsRef.current.set(viewerId, pc);
            stream.getTracks().forEach((track) => pc.addTrack(track, stream));

            pc.onicecandidate = (e) => {
              if (e.candidate) {
                sendWs({
                  type: 'webrtc:signal',
                  toId: viewerId,
                  channel: 'screen',
                  signal: {type: 'ice', candidate: e.candidate},
                });
              }
            };
            pc.onconnectionstatechange = () => {
              if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
                pc.close();
                hostScreenPcsRef.current.delete(viewerId);
              }
            };

            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'webrtc:signal',
              toId: viewerId,
              channel: 'screen',
              signal: {type: 'offer', sdp: offer},
            });
            break;
          }

          case 'screen:remote-input': {
            const ev = msg.event as RemotePointerEvent;
            if (!ev) break;
            if (ev.kind === 'clipboard' && ev.text) {
              setLastRemoteClipboard({
                fromUserName: ev.fromUserName,
                text: ev.text,
                timestamp: ev.timestamp,
              });
              pushNotice('info', `Remote clipboard received from ${ev.fromUserName}`);
            } else {
              setRemotePointers((prev) => [
                ...prev.filter((p) => p.fromId !== ev.fromId || Date.now() - p.timestamp < 3000),
                ev,
              ]);
              window.setTimeout(() => {
                setRemotePointers((prev) => prev.filter((p) => p.timestamp !== ev.timestamp));
              }, 2400);
            }
            break;
          }

          case 'call:ring': {
            const info: IncomingCallInfo = {
              callId: String(msg.callId || ''),
              fromId: String(msg.fromId || ''),
              fromUserName: String(msg.fromUserName || 'LAN Peer'),
              fromDeviceName: String(msg.fromDeviceName || 'Device'),
              startedAt: Date.now(),
            };
            setIncomingCall(info);
            audioEngine.startRingtone();
            notifyBackground('Incoming Voice Call', `${info.fromUserName} is calling on MeshDrop`);
            break;
          }

          case 'call:accept': {
            const fromId = String(msg.fromId || '');
            setActiveCall((prev) => (prev ? {...prev, status: 'connected'} : prev));
            const pc = createVoicePeerConnection(fromId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'webrtc:signal',
              toId: fromId,
              channel: 'voice',
              signal: {type: 'offer', sdp: offer},
            });
            break;
          }

          case 'call:decline': {
            pushNotice('info', `${String(msg.fromUserName || 'Peer')} declined the voice call.`);
            cleanupVoiceCall();
            break;
          }

          case 'call:hangup': {
            pushNotice('info', 'Voice call ended.');
            setIncomingCall(null);
            cleanupVoiceCall();
            break;
          }

          case 'webrtc:signal': {
            const fromId = String(msg.fromId || '');
            const channel = msg.channel === 'screen' ? 'screen' : 'voice';
            await handleWebRtcSignal(
              fromId,
              channel,
              msg.signal as {
                type: string;
                sdp?: RTCSessionDescriptionInit;
                candidate?: RTCIceCandidateInit;
              }
            );
            break;
          }
        }
      };

      ws.onclose = () => {
        if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
        if (closedByUnmount) return;
        attempt += 1;
        setConnectionState('reconnecting');
        const delay = Math.min(8000, 800 * Math.pow(1.5, Math.min(attempt, 6)));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [
    customRoomId,
    pushNotice,
    notifyBackground,
    sendWs,
    createVoicePeerConnection,
    cleanupVoiceCall,
    handleWebRtcSignal,
  ]);

  // Profile updater
  const updateProfile = useCallback(
    (nextUserName: string, nextDeviceName: string) => {
      const cleanUser = nextUserName.trim() || 'LAN User';
      const cleanDevice = nextDeviceName.trim() || 'Local Device';
      setUserName(cleanUser);
      setDeviceName(cleanDevice);
      saveStoredProfile(cleanUser, cleanDevice);
      sendWs({type: 'profile:update', userName: cleanUser, deviceName: cleanDevice});
      pushNotice('success', `Saved identity as ${cleanUser}`);
    },
    [sendWs, pushNotice]
  );

  // Switch Network Room (empty string = auto ISP/LAN group)
  const switchRoom = useCallback(
    (nextRoomCode: string) => {
      const cleaned = nextRoomCode
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 24);
      setCustomRoomId(cleaned);
      if (cleaned) {
        localStorage.setItem('meshdrop_custom_room', cleaned);
      } else {
        localStorage.removeItem('meshdrop_custom_room');
      }
      // Update URL without full reload
      const url = new URL(window.location.href);
      if (cleaned) url.searchParams.set('room', cleaned);
      else url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    },
    []
  );

  // Access control setters
  const updateDefaultAccess = useCallback(
    (level: AccessLevel) => {
      setDefaultAccess(level);
      localStorage.setItem('meshdrop_default_access', level);
      sendWs({
        type: 'permissions:update',
        defaultAccess: level,
        peerPermissions: profileRef.current.peerPermissions,
      });
    },
    [sendWs]
  );

  const updatePeerAccess = useCallback(
    (targetPeerId: string, level: AccessLevel) => {
      setPeerPermissions((prev) => {
        const next = {...prev, [targetPeerId]: level};
        localStorage.setItem('meshdrop_peer_permissions', JSON.stringify(next));
        sendWs({
          type: 'permissions:update',
          defaultAccess: profileRef.current.defaultAccess,
          peerPermissions: next,
        });
        return next;
      });
    },
    [sendWs]
  );

  // Chat sender
  const sendChatMessage = useCallback(
    (toId: string, text: string) => {
      if (!text.trim()) return;
      const id = `${peerIdRef.current}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      sendWs({
        type: 'chat:send',
        id,
        toId,
        text: text.trim(),
      });
    },
    [sendWs]
  );

  // Chunked file transfer sender with Pause / Resume / Cancel
  const sendFiles = useCallback(
    async (
      files: File[],
      toIds: string[] | 'all',
      permission: 'full' | 'readonly' = 'full',
      alsoPostToChat = true
    ) => {
      const otherPeers = peers.filter((p) => p.id !== peerIdRef.current);
      if (otherPeers.length === 0) {
        pushNotice(
          'info',
          'No other devices are connected right now. Open MeshDrop on another device or tab to transfer live.'
        );
        return;
      }

      for (const file of files) {
        const transferId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
        const startedAt = Date.now();
        const localDownloadUrl = URL.createObjectURL(file);

        const control: OutboundTransferControl = {paused: false, cancelled: false};
        outboundControlsRef.current.set(transferId, control);

        const initialItem: FileTransferItem = {
          id: transferId,
          direction: 'send',
          fromId: peerIdRef.current,
          fromUserName: profileRef.current.userName,
          toIds,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
          permission,
          status: 'transferring',
          progress: 0,
          transferredBytes: 0,
          speedBps: 0,
          startedAt,
          downloadUrl: localDownloadUrl,
        };

        setTransfers((prev) => [initialItem, ...prev]);

        sendWs({
          type: 'file:offer',
          transferId,
          toIds,
          fileName: file.name,
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
          totalChunks,
          permission,
        });

        if (alsoPostToChat) {
          const chatTarget = toIds === 'all' ? 'all' : toIds.length === 1 ? toIds[0] : 'all';
          sendWs({
            type: 'chat:send',
            id: `chat-${transferId}`,
            toId: chatTarget,
            text: `Shared file: ${file.name}`,
            attachment: {
              transferId,
              fileName: file.name,
              fileSize: file.size,
              fileType: file.type || 'application/octet-stream',
              permission,
            },
          });
        }

        let transferredBytes = 0;
        for (let i = 0; i < totalChunks; i++) {
          while (control.paused && !control.cancelled) {
            await new Promise((r) => setTimeout(r, 150));
          }
          if (control.cancelled) {
            sendWs({type: 'file:cancel', transferId, toIds});
            setTransfers((prev) =>
              prev.map((t) => (t.id === transferId ? {...t, status: 'cancelled'} : t))
            );
            outboundControlsRef.current.delete(transferId);
            return;
          }

          // Wait if socket briefly reconnecting (Android background resilience!)
          while (
            (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) &&
            !control.cancelled
          ) {
            await new Promise((r) => setTimeout(r, 300));
          }

          const start = i * CHUNK_SIZE;
          const end = Math.min(file.size, start + CHUNK_SIZE);
          const slice = file.slice(start, end);
          const buffer = await slice.arrayBuffer();
          const b64 = arrayBufferToBase64(buffer);

          sendWs({
            type: 'file:chunk',
            transferId,
            toIds,
            chunkIndex: i,
            data: b64,
          });

          transferredBytes = end;
          const elapsedSec = Math.max(0.05, (Date.now() - startedAt) / 1000);
          const speedBps = transferredBytes / elapsedSec;
          const progress = Math.min(99, Math.round(((i + 1) / totalChunks) * 100));

          setTransfers((prev) =>
            prev.map((t) =>
              t.id === transferId
                ? {...t, status: 'transferring', progress, transferredBytes, speedBps}
                : t
            )
          );

          // Small yield to keep UI buttery smooth on mobile
          await new Promise((r) => setTimeout(r, 12));
        }

        sendWs({type: 'file:complete', transferId, toIds});
        outboundControlsRef.current.delete(transferId);
        const completedAt = Date.now();
        const elapsedSec = Math.max(0.05, (completedAt - startedAt) / 1000);

        setTransfers((prev) =>
          prev.map((t) => {
            if (t.id !== transferId) return t;
            const done: FileTransferItem = {
              ...t,
              status: 'completed',
              progress: 100,
              transferredBytes: file.size,
              speedBps: file.size / elapsedSec,
              completedAt,
            };
            persistTransferRecord(done);
            return done;
          })
        );

        pushNotice('success', `Sent ${file.name}`);
      }
    },
    [peers, sendWs, pushNotice]
  );

  const togglePauseTransfer = useCallback((transferId: string) => {
    const ctrl = outboundControlsRef.current.get(transferId);
    if (!ctrl) return;
    ctrl.paused = !ctrl.paused;
    setTransfers((prev) =>
      prev.map((t) =>
        t.id === transferId ? {...t, status: ctrl.paused ? 'paused' : 'transferring'} : t
      )
    );
  }, []);

  const cancelTransfer = useCallback(
    (transferId: string) => {
      const ctrl = outboundControlsRef.current.get(transferId);
      if (ctrl) {
        ctrl.cancelled = true;
      } else {
        sendWs({type: 'file:cancel', transferId, toIds: 'all'});
      }
      setTransfers((prev) =>
        prev.map((t) => (t.id === transferId ? {...t, status: 'cancelled'} : t))
      );
    },
    [sendWs]
  );

  const clearTransferHistory = useCallback(() => {
    setTransfers((prev) => prev.filter((t) => t.status === 'transferring' || t.status === 'paused'));
    clearPersistedTransfers();
  }, []);

  // Screen Share & Camera Mirroring
  const startScreenShare = useCallback(
    async (mode: 'screen' | 'camera', allowControl = true) => {
      try {
        stopScreenShare();
        let stream: MediaStream;
        if (mode === 'screen') {
          if (!navigator.mediaDevices?.getDisplayMedia) {
            pushNotice(
              'info',
              'Screen capture is unavailable on this mobile browser. Starting Device Camera Mirror instead.'
            );
            stream = await navigator.mediaDevices.getUserMedia({
              video: {facingMode: 'environment'},
              audio: false,
            });
            mode = 'camera';
          } else {
            stream = await navigator.mediaDevices.getDisplayMedia({
              video: {frameRate: {ideal: 30}},
              audio: true,
            });
          }
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {facingMode: 'environment'},
            audio: false,
          });
        }

        localScreenStreamRef.current = stream;
        setLocalScreenStream(stream);
        setLocalShareMode(mode);
        setScreenAllowControl(allowControl);

        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          stopScreenShare();
        });

        sendWs({
          type: 'screen:status',
          isScreenSharing: true,
          mode,
          allowControl,
        });
        pushNotice(
          'success',
          mode === 'screen' ? 'Screen mirroring is now live on your LAN' : 'Camera mirror is live'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Capture cancelled';
        pushNotice('error', `Could not start mirroring: ${msg}`);
      }
    },
    [stopScreenShare, sendWs, pushNotice]
  );

  const updateScreenControlPermission = useCallback(
    (allow: boolean) => {
      setScreenAllowControl(allow);
      if (localScreenStreamRef.current) {
        sendWs({
          type: 'screen:status',
          isScreenSharing: true,
          mode: localShareMode,
          allowControl: allow,
        });
      }
    },
    [sendWs, localShareMode]
  );

  const requestViewScreen = useCallback(
    (hostId: string) => {
      stopViewingScreen();
      setViewingHostId(hostId);
      sendWs({type: 'screen:request-view', hostId});
    },
    [stopViewingScreen, sendWs]
  );

  const sendRemoteScreenInput = useCallback(
    (hostId: string, kind: 'move' | 'click' | 'clipboard', x = 0, y = 0, text?: string) => {
      sendWs({
        type: 'screen:remote-input',
        hostId,
        kind,
        x,
        y,
        text,
      });
    },
    [sendWs]
  );

  // Voice Call Actions
  const startVoiceCall = useCallback(
    async (targetPeer: DevicePeer) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {echoCancellation: true, noiseSuppression: true},
          video: false,
        });
        localAudioStreamRef.current = stream;
        startMicMeter(stream);
        const callId = `call-${Date.now()}`;
        setActiveCall({
          callId,
          peerId: targetPeer.id,
          peerUserName: targetPeer.userName,
          peerDeviceName: targetPeer.deviceName,
          status: 'dialing',
          startedAt: Date.now(),
          muted: false,
        });
        sendWs({type: 'call:ring', callId, toId: targetPeer.id});
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Microphone permission denied';
        pushNotice('error', `Voice call failed: ${msg}`);
      }
    },
    [sendWs, startMicMeter, pushNotice]
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    audioEngine.stopRingtone();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {echoCancellation: true, noiseSuppression: true},
        video: false,
      });
      localAudioStreamRef.current = stream;
      startMicMeter(stream);
      const callInfo = incomingCall;
      setIncomingCall(null);
      setActiveCall({
        callId: callInfo.callId,
        peerId: callInfo.fromId,
        peerUserName: callInfo.fromUserName,
        peerDeviceName: callInfo.fromDeviceName,
        status: 'connected',
        startedAt: Date.now(),
        muted: false,
      });
      createVoicePeerConnection(callInfo.fromId);
      sendWs({type: 'call:accept', callId: callInfo.callId, toId: callInfo.fromId});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone unavailable';
      pushNotice('error', `Could not accept call: ${msg}`);
      sendWs({type: 'call:decline', callId: incomingCall.callId, toId: incomingCall.fromId});
      setIncomingCall(null);
    }
  }, [incomingCall, startMicMeter, createVoicePeerConnection, sendWs, pushNotice]);

  const declineIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    audioEngine.stopRingtone();
    sendWs({type: 'call:decline', callId: incomingCall.callId, toId: incomingCall.fromId});
    setIncomingCall(null);
  }, [incomingCall, sendWs]);

  const hangupVoiceCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current) {
      sendWs({type: 'call:hangup', callId: current.callId, toId: current.peerId});
    }
    cleanupVoiceCall();
  }, [sendWs, cleanupVoiceCall]);

  const toggleCallMute = useCallback(() => {
    if (!localAudioStreamRef.current) return;
    setActiveCall((prev) => {
      if (!prev) return null;
      const nextMuted = !prev.muted;
      localAudioStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
      return {...prev, muted: nextMuted};
    });
  }, []);

  // File Sync Vault Actions
  const uploadSyncFiles = useCallback(
    async (
      files: File[],
      opts: {accessPolicy: 'everyone' | 'selected'; allowedPeerIds: string[]; readOnly: boolean}
    ) => {
      if (!roomId) return;
      for (const file of files) {
        const res = await fetch('/api/sync/upload', {
          method: 'POST',
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
            'x-room-id': roomId,
            'x-peer-id': peerIdRef.current,
            'x-file-name': encodeURIComponent(file.name),
            'x-file-type': file.type || 'application/octet-stream',
            'x-access-policy': opts.accessPolicy,
            'x-allowed-peers': opts.allowedPeerIds.join(','),
            'x-readonly': String(opts.readOnly),
          },
          body: file,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({error: 'Upload failed'}));
          pushNotice('error', data.error || `Failed to sync ${file.name}`);
        } else {
          pushNotice('success', `Synced ${file.name} to LAN vault`);
        }
      }
    },
    [roomId, pushNotice]
  );

  const deleteSyncFile = useCallback(
    async (fileId: string) => {
      if (!roomId) return;
      const res = await fetch(
        `/api/sync/${encodeURIComponent(roomId)}/${encodeURIComponent(fileId)}?peerId=${encodeURIComponent(peerIdRef.current)}`,
        {method: 'DELETE'}
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({error: 'Cannot delete file'}));
        pushNotice('error', data.error || 'Could not remove synced file');
      } else {
        pushNotice('info', 'Removed file from LAN Sync Vault');
      }
    },
    [roomId, pushNotice]
  );

  const updateSyncFilePolicy = useCallback(
    (
      fileId: string,
      opts: {accessPolicy?: 'everyone' | 'selected'; allowedPeerIds?: string[]; readOnly?: boolean}
    ) => {
      sendWs({type: 'sync:update-policy', fileId, ...opts});
    },
    [sendWs]
  );

  const getSyncDownloadUrl = useCallback(
    (fileId: string) => {
      return `/api/sync/download/${encodeURIComponent(roomId)}/${encodeURIComponent(fileId)}?peerId=${encodeURIComponent(peerIdRef.current)}`;
    },
    [roomId]
  );

  // Music Sync Actions
  const controlMusic = useCallback(
    (
      action: 'select' | 'play' | 'pause' | 'seek',
      payload?: {trackId?: string; positionSec?: number; autoPlay?: boolean}
    ) => {
      sendWs({type: 'music:control', action, ...payload});
    },
    [sendWs]
  );

  const uploadMusicTrack = useCallback(
    async (file: File) => {
      if (!roomId) return;
      // Read real duration from browser audio metadata
      let duration = 180;
      try {
        const tempUrl = URL.createObjectURL(file);
        duration = await new Promise<number>((resolve) => {
          const audio = new Audio();
          audio.preload = 'metadata';
          audio.onloadedmetadata = () => {
            const d = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 180;
            URL.revokeObjectURL(tempUrl);
            resolve(d);
          };
          audio.onerror = () => {
            URL.revokeObjectURL(tempUrl);
            resolve(180);
          };
          audio.src = tempUrl;
        });
      } catch {
        duration = 180;
      }

      const res = await fetch('/api/music/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'audio/mpeg',
          'x-room-id': roomId,
          'x-peer-id': peerIdRef.current,
          'x-track-title': encodeURIComponent(file.name),
          'x-track-duration': String(duration),
          'x-file-type': file.type || 'audio/mpeg',
        },
        body: file,
      });

      if (!res.ok) {
        pushNotice('error', `Could not upload ${file.name}`);
      } else {
        const data = await res.json();
        pushNotice('success', `Added "${data.track?.title || file.name}" to LAN playlist`);
      }
    },
    [roomId, pushNotice]
  );

  const reportWakeLockStatus = useCallback(
    (active: boolean) => {
      sendWs({type: 'profile:update', wakeLockActive: active});
    },
    [sendWs]
  );

  const hasActiveTransferOrCall =
    Boolean(activeCall) ||
    Boolean(localScreenStream) ||
    transfers.some((t) => t.status === 'transferring');

  return {
    selfId: peerIdRef.current,
    platform: platformRef.current,
    browser: browserRef.current,
    userName,
    deviceName,
    updateProfile,
    connectionState,
    roomId,
    autoRoomId,
    customRoomId,
    switchRoom,
    clientIp,
    serverTimeOffsetMs,
    peers,
    messages,
    sendChatMessage,
    transfers,
    sendFiles,
    togglePauseTransfer,
    cancelTransfer,
    clearTransferHistory,
    defaultAccess,
    peerPermissions,
    updateDefaultAccess,
    updatePeerAccess,
    syncFiles,
    uploadSyncFiles,
    deleteSyncFile,
    updateSyncFilePolicy,
    getSyncDownloadUrl,
    musicState,
    controlMusic,
    uploadMusicTrack,
    localScreenStream,
    localShareMode,
    screenAllowControl,
    updateScreenControlPermission,
    startScreenShare,
    stopScreenShare,
    remoteScreenStream,
    viewingHostId,
    requestViewScreen,
    stopViewingScreen,
    sendRemoteScreenInput,
    remotePointers,
    lastRemoteClipboard,
    incomingCall,
    activeCall,
    remoteAudioStream,
    micLevel,
    startVoiceCall,
    acceptIncomingCall,
    declineIncomingCall,
    hangupVoiceCall,
    toggleCallMute,
    notices,
    dismissNotice,
    reportWakeLockStatus,
    hasActiveTransferOrCall,
  };
}
