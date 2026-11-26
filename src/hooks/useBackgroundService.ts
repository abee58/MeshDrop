import {useCallback, useEffect, useRef, useState} from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
}

/**
 * Provides Android & Mobile background transfer resilience:
 * 1. Screen Wake Lock API (prevents OS sleep during transfers/calls)
 * 2. Silent MediaSession Keep-Alive audio loop (prevents Android Chrome from freezing WebSockets when switching apps)
 * 3. Browser Notifications for completed background transfers & incoming calls
 * 4. Service Worker registration verification
 */
export function useBackgroundService(hasActiveTransferOrCall: boolean) {
  const [keepAliveEnabled, setKeepAliveEnabled] = useState<boolean>(() => {
    return localStorage.getItem('meshdrop_bg_keepalive') !== 'false';
  });
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);
  const [swActive, setSwActive] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );
  const [mediaSessionActive, setMediaSessionActive] = useState(false);

  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const silentAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setWakeLockSupported('wakeLock' in navigator);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        setSwActive(regs.length > 0);
      });
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      const nav = navigator as unknown as {
        wakeLock: {request: (type: 'screen') => Promise<WakeLockSentinelLike>};
      };
      if (sentinelRef.current && !sentinelRef.current.released) return;
      const sentinel = await nav.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        await sentinelRef.current.release();
      }
    } catch {
      // Ignore
    }
    sentinelRef.current = null;
    setWakeLockActive(false);
  }, []);

  const startSilentMediaKeepAlive = useCallback(() => {
    try {
      if (!silentAudioRef.current) {
        // Minimal valid silent 1-second WAV data URI to hold Android foreground media session during transfers
        const silentWav =
          'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        const audio = new Audio(silentWav);
        audio.loop = true;
        audio.volume = 0.001;
        silentAudioRef.current = audio;
      }
      silentAudioRef.current
        .play()
        .then(() => {
          setMediaSessionActive(true);
          if ('mediaSession' in navigator) {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: 'MeshDrop Background Transfer Service',
              artist: 'Keeping LAN connection active',
              album: 'MeshDrop',
            });
            navigator.mediaSession.playbackState = 'playing';
          }
        })
        .catch(() => {
          // Will activate once user interacts
        });
    } catch {
      // Ignore
    }
  }, []);

  const stopSilentMediaKeepAlive = useCallback(() => {
    if (silentAudioRef.current) {
      silentAudioRef.current.pause();
    }
    setMediaSessionActive(false);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
  }, []);

  // Automatically engage Wake Lock & Background Keep-Alive during transfers/calls or when user enabled
  useEffect(() => {
    const shouldHold = keepAliveEnabled || hasActiveTransferOrCall;
    if (shouldHold) {
      acquireWakeLock();
      if (hasActiveTransferOrCall) {
        startSilentMediaKeepAlive();
      } else {
        stopSilentMediaKeepAlive();
      }
    } else {
      releaseWakeLock();
      stopSilentMediaKeepAlive();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && shouldHold) {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    keepAliveEnabled,
    hasActiveTransferOrCall,
    acquireWakeLock,
    releaseWakeLock,
    startSilentMediaKeepAlive,
    stopSilentMediaKeepAlive,
  ]);

  const toggleKeepAlive = useCallback(
    (enabled: boolean) => {
      setKeepAliveEnabled(enabled);
      localStorage.setItem('meshdrop_bg_keepalive', String(enabled));
      if (enabled) {
        acquireWakeLock();
        startSilentMediaKeepAlive();
      } else {
        releaseWakeLock();
        stopSilentMediaKeepAlive();
      }
    },
    [acquireWakeLock, releaseWakeLock, startSilentMediaKeepAlive, stopSilentMediaKeepAlive]
  );

  const requestNotifications = useCallback(async () => {
    if (typeof Notification === 'undefined') return 'denied' as NotificationPermission;
    const perm = await Notification.requestPermission();
    setNotificationPermission(perm);
    return perm;
  }, []);

  const notifyBackground = useCallback(
    (title: string, body: string) => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      if (document.visibilityState === 'hidden') {
        try {
          new Notification(title, {body, icon: '/pwa-192x192.png'});
        } catch {
          // Fallback if SW notification required
          navigator.serviceWorker?.ready
            .then((reg) => reg.showNotification(title, {body, icon: '/pwa-192x192.png'}))
            .catch(() => {});
        }
      }
    },
    []
  );

  return {
    keepAliveEnabled,
    toggleKeepAlive,
    wakeLockActive,
    wakeLockSupported,
    mediaSessionActive,
    swActive,
    notificationPermission,
    requestNotifications,
    notifyBackground,
  };
}
