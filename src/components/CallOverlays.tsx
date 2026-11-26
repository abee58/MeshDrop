import React, {useEffect, useRef, useState} from 'react';
import {Mic, MicOff, Phone, PhoneIncoming, PhoneOff} from 'lucide-react';
import type {ActiveCallState, IncomingCallInfo} from '../types';
import {formatDuration} from '../lib/deviceDetect';

interface CallOverlaysProps {
  incomingCall: IncomingCallInfo | null;
  activeCall: ActiveCallState | null;
  remoteAudioStream: MediaStream | null;
  speakerVolume: number;
  onAccept: () => void;
  onDecline: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onOpenVoiceTab: () => void;
}

export const CallOverlays: React.FC<CallOverlaysProps> = ({
  incomingCall,
  activeCall,
  remoteAudioStream,
  speakerVolume,
  onAccept,
  onDecline,
  onHangup,
  onToggleMute,
  onOpenVoiceTab,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Attach remote WebRTC audio stream globally so call continues across all tabs
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (remoteAudioStream) {
      el.srcObject = remoteAudioStream;
      el.volume = speakerVolume;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [remoteAudioStream, speakerVolume]);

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
    <>
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {/* Persistent Active Call Strip */}
      {activeCall && (
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-900 px-4 py-2 text-white lg:px-6">
          <button
            type="button"
            onClick={onOpenVoiceTab}
            className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
          >
            <Phone className="h-4 w-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-semibold text-white truncate block">
                {activeCall.peerUserName}
              </span>
              <span className="text-[11px] text-slate-300 font-mono tabular-nums">
                {activeCall.status === 'dialing'
                  ? 'Ringing...'
                  : `Connected · ${formatDuration(elapsedSec)}`}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                activeCall.muted
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
              }`}
            >
              {activeCall.muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{activeCall.muted ? 'Muted' : 'Mute'}</span>
            </button>
            <button
              type="button"
              onClick={onHangup}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 transition-colors cursor-pointer"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              <span>End</span>
            </button>
          </div>
        </div>
      )}

      {/* Incoming Call Dialog */}
      {incomingCall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50 text-blue-600 shrink-0">
                <PhoneIncoming className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">Incoming LAN Voice Call</div>
                <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                  {incomingCall.fromUserName}
                </h3>
                <div className="text-xs text-slate-500 truncate">{incomingCall.fromDeviceName}</div>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onDecline}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <PhoneOff className="h-4 w-4 text-red-600" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={onAccept}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
              >
                <Phone className="h-4 w-4" />
                <span>Accept</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
