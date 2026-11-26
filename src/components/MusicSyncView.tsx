import React, {useEffect, useRef, useState} from 'react';
import {
  Music2,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {MusicSyncState, MusicTrack} from '../types';
import {audioEngine} from '../lib/audioEngine';
import {formatDuration} from '../lib/deviceDetect';

interface MusicSyncViewProps {
  musicState: MusicSyncState;
  serverTimeOffsetMs: number;
  onControlMusic: (
    action: 'select' | 'play' | 'pause' | 'seek',
    payload?: {trackId?: string; positionSec?: number; autoPlay?: boolean}
  ) => void;
  onUploadTrack: (file: File) => Promise<void>;
}

export const MusicSyncView: React.FC<MusicSyncViewProps> = ({
  musicState,
  serverTimeOffsetMs,
  onControlMusic,
  onUploadTrack,
}) => {
  const [followSync, setFollowSync] = useState(true);
  const [volume, setVolume] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [bars, setBars] = useState<number[]>(() => Array.from({length: 28}, () => 8));
  const [uploading, setUploading] = useState(false);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const tracks = musicState.tracks;
  const currentTrack: MusicTrack | null =
    tracks.find((t) => t.id === musicState.currentTrackId) || tracks[0] || null;

  const computeSyncedPosition = () => {
    if (!currentTrack) return 0;
    if (!musicState.isPlaying) return Math.min(currentTrack.duration, musicState.positionSec);
    const serverNow = Date.now() + serverTimeOffsetMs;
    const elapsed = Math.max(0, (serverNow - musicState.updatedAtServerMs) / 1000);
    const rawPos = musicState.positionSec + elapsed;
    return currentTrack.duration > 0 ? rawPos % currentTrack.duration : rawPos;
  };

  // Sync audio playback (both built-in Web Audio synth and uploaded MP3/WAV tracks)
  useEffect(() => {
    const effectiveVol = muted ? 0 : volume;
    audioEngine.setVolume(effectiveVol);
    if (audioElRef.current) {
      audioElRef.current.volume = effectiveVol;
    }
  }, [volume, muted]);

  useEffect(() => {
    const audioEl = audioElRef.current;

    if (!followSync || !currentTrack || !musicState.isPlaying) {
      audioEngine.stopBuiltInTrack();
      if (audioEl && !audioEl.paused) {
        audioEl.pause();
      }
      setCurrentSec(computeSyncedPosition());
      return;
    }

    const targetPos = computeSyncedPosition();
    setCurrentSec(targetPos);

    if (currentTrack.sourceType === 'builtin' && currentTrack.presetKey) {
      if (audioEl && !audioEl.paused) audioEl.pause();
      audioEngine.startBuiltInTrack(currentTrack.presetKey, targetPos);
    } else if (currentTrack.sourceType === 'uploaded' && currentTrack.url && audioEl) {
      audioEngine.stopBuiltInTrack();
      const targetSrc = new URL(currentTrack.url, window.location.origin).href;
      if (audioEl.src !== targetSrc) {
        audioEl.src = targetSrc;
      }
      if (Math.abs(audioEl.currentTime - targetPos) > 0.75) {
        audioEl.currentTime = targetPos;
      }
      audioEl.play().catch(() => {});
    }

    return () => {
      audioEngine.stopBuiltInTrack();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    followSync,
    currentTrack?.id,
    musicState.isPlaying,
    musicState.positionSec,
    musicState.updatedAtServerMs,
  ]);

  // Progress ticker + live visualizer
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!currentTrack) return;
      if (musicState.isPlaying) {
        setCurrentSec(computeSyncedPosition());
        if (followSync && currentTrack.sourceType === 'builtin') {
          setBars(audioEngine.getFrequencyBars(28));
        } else if (followSync) {
          // Gentle responsive audio wave when playing HTML5 uploaded audio
          setBars((prev) =>
            prev.map((_, i) =>
              Math.max(
                10,
                Math.min(
                  94,
                  Math.round(35 + Math.sin(Date.now() / 160 + i * 0.55) * 28 + Math.random() * 20)
                )
              )
            )
          );
        }
      } else {
        setBars(Array.from({length: 28}, () => 6));
      }
    }, 110);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicState.isPlaying, currentTrack?.id, followSync, musicState.positionSec, musicState.updatedAtServerMs]);

  const handleTogglePlay = () => {
    if (!currentTrack) return;
    if (musicState.isPlaying) {
      onControlMusic('pause', {positionSec: currentSec});
    } else {
      onControlMusic('play', {positionSec: currentSec});
    }
  };

  const handleStepTrack = (delta: number) => {
    if (tracks.length === 0) return;
    const idx = tracks.findIndex((t) => t.id === currentTrack?.id);
    const nextIdx = (idx + delta + tracks.length) % tracks.length;
    onControlMusic('select', {trackId: tracks[nextIdx].id, autoPlay: true});
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await onUploadTrack(file);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <audio ref={audioElRef} preload="auto" playsInline className="hidden" />

      {/* Main Synced Player Deck */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Radio className="h-3.5 w-3.5 text-blue-600" />
              <span>Multi-Device Synchronized LAN Audio</span>
              {musicState.hostName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Controlled by {musicState.hostName}</span>
                </>
              )}
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-slate-900 truncate">
              {currentTrack ? currentTrack.title : 'Select a Track'}
            </h2>
            <p className="text-xs text-slate-500">
              {currentTrack ? currentTrack.artist : 'Upload an MP3/WAV or pick a built-in studio track'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={followSync}
                onChange={(e) => setFollowSync(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Play on This Device</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Uploading...' : 'Add Audio File'}</span>
            </button>
          </div>
        </div>

        {/* Spectrum Visualizer */}
        <div className="mt-6 flex h-24 items-end gap-1 rounded-lg border border-slate-200 bg-slate-950 px-4 py-3">
          {bars.map((val, idx) => (
            <div
              key={idx}
              className="flex-1 rounded-xs bg-blue-500/85 transition-all duration-100"
              style={{height: `${Math.max(6, val)}%`}}
            />
          ))}
        </div>

        {/* Scrubber & Transport Controls */}
        <div className="mt-5 space-y-3">
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-slate-600 tabular-nums w-11">
              {formatDuration(currentSec)}
            </span>
            <input
              type="range"
              min={0}
              max={currentTrack?.duration || 180}
              value={Math.min(currentSec, currentTrack?.duration || 180)}
              onChange={(e) => {
                const pos = Number(e.target.value);
                setCurrentSec(pos);
                onControlMusic('seek', {positionSec: pos});
              }}
              aria-label="Track progress"
              className="flex-1 accent-blue-600 cursor-pointer"
            />
            <span className="font-mono text-xs text-slate-600 tabular-nums w-11 text-right">
              {formatDuration(currentTrack?.duration || 0)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleStepTrack(-1)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                aria-label="Previous track"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                {musicState.isPlaying ? (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>Pause All</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    <span>Play Synced</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleStepTrack(1)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                aria-label="Next track"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setMuted(false);
                  setVolume(Number(e.target.value));
                }}
                aria-label="Music volume"
                className="w-28 accent-blue-600"
              />
              <span className="font-mono text-xs text-slate-600 tabular-nums w-9">
                {Math.round((muted ? 0 : volume) * 100)}%
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Shared LAN Playlist */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Shared Network Playlist
          </h3>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {tracks.length} tracks
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {tracks.map((track, idx) => {
            const isActive = track.id === currentTrack?.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onControlMusic('select', {trackId: track.id, autoPlay: true})}
                className={`flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors cursor-pointer ${
                  isActive ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono text-xs text-slate-400 tabular-nums w-5">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <Music2
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium truncate ${
                        isActive ? 'text-blue-900 font-semibold' : 'text-slate-900'
                      }`}
                    >
                      {track.title}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {track.artist} · {track.sourceType === 'uploaded' ? 'Uploaded MP3/Audio' : 'Built-In Studio Audio'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {isActive && musicState.isPlaying && (
                    <span className="text-xs font-medium text-blue-700">Playing</span>
                  )}
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {formatDuration(track.duration)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
