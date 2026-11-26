import type {PlatformType} from '../types';

export function detectPlatform(): PlatformType {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/.test(ua)) return 'android';
  if (/mac os x|macintosh/.test(ua)) return 'macos';
  if (/windows|win32|win64/.test(ua)) return 'windows';
  if (/linux/.test(ua)) return 'linux';
  return 'unknown';
}

export function detectBrowser(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\/|Opera/.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return 'Safari';
  return 'Browser';
}

export function platformLabel(platform: PlatformType): string {
  switch (platform) {
    case 'macos':
      return 'macOS';
    case 'windows':
      return 'Windows PC';
    case 'android':
      return 'Android';
    case 'ios':
      return 'iPhone / iPad';
    case 'linux':
      return 'Linux';
    default:
      return 'Local Device';
  }
}

export function getOrCreatePeerId(): string {
  const key = 'meshdrop_peer_id_v1';
  // Use sessionStorage per tab so opening two tabs on the same computer shows two distinct LAN peers!
  let id = sessionStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().slice(0, 12)
        : `peer-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

export function getStoredProfile(): {userName: string; deviceName: string} {
  const platform = detectPlatform();
  const browser = detectBrowser();
  const savedUser = localStorage.getItem('meshdrop_user_name');
  const savedDevice = localStorage.getItem('meshdrop_device_name');
  const defaultDevice = `${platformLabel(platform)} (${browser})`;
  const defaultUser = `User ${getOrCreatePeerId().slice(0, 4).toUpperCase()}`;
  return {
    userName: savedUser && savedUser.trim() ? savedUser : defaultUser,
    deviceName: savedDevice && savedDevice.trim() ? savedDevice : defaultDevice,
  };
}

export function saveStoredProfile(userName: string, deviceName: string) {
  localStorage.setItem('meshdrop_user_name', userName.trim());
  localStorage.setItem('meshdrop_device_name', deviceName.trim());
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '0 KB/s';
  return `${formatBytes(bps)}/s`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatClockTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}
