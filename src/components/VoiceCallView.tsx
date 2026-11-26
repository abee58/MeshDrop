import React, {useEffect, useState} from 'react';
import {Mic, MicOff, PhoneCall, PhoneOff, Volume2} from 'lucide-react';
import type {AccessLevel, ActiveCallState, DevicePeer} from '../types';
import {formatDuration, platformLabel} from '../lib/deviceDetect';
import {PlatformIcon} from './PlatformIcon';

interface VoiceCallViewProps {
  selfId: string;
  peers: DevicePeer[];
  defaultAccess: AccessLevel;
  peerPermissions: Record<string, AccessLevel>;
  activeCall: ActiveCallState | null;
  micLevel: number;
  speakerVolume: number;
  onChangeSpeakerVolume: (v: number) => void;
  onStartCall: (peer: DevicePeer) => void;
  onHangup: () => void;
  onToggleMute: () => void;
}

export const VoiceCallView: React.FC<VoiceCallViewProps> = ({
  selfId,
  peers,
  defaultAccess,
  peerPermissions,
  activeCall,
  micLevel,
  speakerVolume,
  onChangeSpeakerVolume,
  onStartCall,
  onHangup,
  onToggleMute,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const otherPeers = peers.filter((p) => p.id !== selfId);

  useEffect(() => {
    if (!activeCall) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - activeCall.startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeCall]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Active Voice Session Stage */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        {activeCall ? (
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-emerald-700">
                {activeCall.status === 'dialing' ? 'Ringing peer over LAN...' : 'Voice Call Connected'}
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                {activeCall.peerUserName}
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{activeCall.peerDeviceName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {formatDuration(elapsedSec)}
                </span>
              </div>

              {/* Real Live Microphone Input Level Bars */}
              <div className="pt-3">
                <div className="mb-1 text-[11px] font-medium text-slate-500">
                  Microphone Input {activeCall.muted ? '(Muted)' : ''}
                </div>
                <div className="flex h-6 items-end gap-1">
                  {Array.from({length: 18}).map((_, i) => {
                    const threshold = (i / 18) * 100;
                    const active = !activeCall.muted && micLevel > threshold;
                    return (
                      <div
                        key={i}
                        className={`w-2 rounded-xs transition-all duration-75 ${
                          active ? 'bg-blue-600' : 'bg-slate-200'
                        }`}
                        style={{height: `${30 + (i % 4) * 18}%`}}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4 sm:items-end">
              <div className="flex items-center gap-2.5">
                <Volume2 className="h-4 w-4 text-slate-500" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={speakerVolume}
                  onChange={(e) => onChangeSpeakerVolume(Number(e.target.value))}
                  aria-label="Speaker volume"
                  className="w-36 accent-blue-600"
                />
                <span className="font-mono text-xs text-slate-600 tabular-nums w-9">
                  {Math.round(speakerVolume * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    activeCall.muted
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {activeCall.muted ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                  <span>{activeCall.muted ? 'Unmute Mic' : 'Mute Mic'}</span>
                </button>
                <button
                  type="button"
                  onClick={onHangup}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span>End Call</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Direct LAN Voice Intercom
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Clear peer-to-peer WebRTC voice calls over your local Wi-Fi or ISP network. Calls stay active while you transfer files or share your screen.
              </p>
            </div>
            <div className="text-xs font-mono text-slate-500 tabular-nums">
              {otherPeers.length} {otherPeers.length === 1 ? 'peer' : 'peers'} ready
            </div>
          </div>
        )}
      </section>

      {/* Peers Directory */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Devices Available for Voice Call
          </h3>
        </div>

        {otherPeers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No other devices are connected right now. Pair a phone or PC on the same network to call.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {otherPeers.map((peer) => {
              const perm = peerPermissions[peer.id] ?? defaultAccess;
              const isCurrentCallPeer = activeCall?.peerId === peer.id;
              return (
                <div
                  key={peer.id}
                  className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 shrink-0">
                      <PlatformIcon platform={peer.platform} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {peer.userName}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 truncate">
                        {peer.deviceName} · {platformLabel(peer.platform)} ·{' '}
                        <span className="font-mono tabular-nums">{peer.ipLabel}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={perm === 'blocked' || Boolean(activeCall)}
                    onClick={() => onStartCall(peer)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    <span>
                      {isCurrentCallPeer
                        ? 'In Call'
                        : perm === 'blocked'
                          ? 'Blocked'
                          : 'Voice Call'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
