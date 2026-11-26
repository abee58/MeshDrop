import {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import type {ActiveTab} from './types';
import {useBackgroundService} from './hooks/useBackgroundService';
import {useMeshNetwork} from './hooks/useMeshNetwork';
import {Sidebar} from './components/Sidebar';
import {TopBar} from './components/TopBar';
import {CallOverlays} from './components/CallOverlays';
import {OfflineIndicator} from './components/PWAInstallButton';
import {DevicesView} from './components/DevicesView';
import {MessengerDropView} from './components/MessengerDropView';
import {ScreenMirrorView} from './components/ScreenMirrorView';
import {VoiceCallView} from './components/VoiceCallView';
import {MusicSyncView} from './components/MusicSyncView';
import {FileSyncView} from './components/FileSyncView';
import {DeviceSettingsView} from './components/DeviceSettingsView';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('devices');
  const [selectedChatPeerId, setSelectedChatPeerId] = useState<string>('all');
  const [speakerVolume, setSpeakerVolume] = useState<number>(0.85);

  // Bridge notifyBackground callback without circular hook ordering
  const notifyRef = useRef<(title: string, body: string) => void>(() => {});
  const mesh = useMeshNetwork((title, body) => notifyRef.current(title, body));
  const bgService = useBackgroundService(mesh.hasActiveTransferOrCall);

  useEffect(() => {
    notifyRef.current = bgService.notifyBackground;
  }, [bgService.notifyBackground]);

  useEffect(() => {
    mesh.reportWakeLockStatus(bgService.wakeLockActive || bgService.mediaSessionActive);
  }, [bgService.wakeLockActive, bgService.mediaSessionActive, mesh.reportWakeLockStatus]);

  const activeTransfersCount = mesh.transfers.filter(
    (t) => t.status === 'transferring' || t.status === 'paused'
  ).length;
  const activeScreenSharesCount = mesh.peers.filter((p) => p.isScreenSharing).length;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onlineCount={mesh.peers.length}
        activeTransfersCount={activeTransfersCount}
        activeScreenSharesCount={activeScreenSharesCount}
        isInCall={Boolean(mesh.activeCall)}
        isMusicPlaying={mesh.musicState.isPlaying}
        roomId={mesh.roomId}
        userName={mesh.userName}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeTab={activeTab}
          roomId={mesh.roomId}
          clientIp={mesh.clientIp}
          connectionState={mesh.connectionState}
          peerCount={mesh.peers.length}
          onOpenSetup={() => setActiveTab('settings')}
        />

        <CallOverlays
          incomingCall={mesh.incomingCall}
          activeCall={mesh.activeCall}
          remoteAudioStream={mesh.remoteAudioStream}
          speakerVolume={speakerVolume}
          onAccept={() => {
            mesh.acceptIncomingCall();
            setActiveTab('voice');
          }}
          onDecline={mesh.declineIncomingCall}
          onHangup={mesh.hangupVoiceCall}
          onToggleMute={mesh.toggleCallMute}
          onOpenVoiceTab={() => setActiveTab('voice')}
        />

        <main className="flex-1 overflow-y-auto px-4 py-5 pb-20 lg:px-6 lg:py-6 lg:pb-8">
          {activeTab === 'devices' && (
            <DevicesView
              selfId={mesh.selfId}
              userName={mesh.userName}
              deviceName={mesh.deviceName}
              roomId={mesh.roomId}
              clientIp={mesh.clientIp}
              peers={mesh.peers}
              defaultAccess={mesh.defaultAccess}
              peerPermissions={mesh.peerPermissions}
              onUpdateDefaultAccess={mesh.updateDefaultAccess}
              onUpdatePeerAccess={mesh.updatePeerAccess}
              onMessagePeer={(peerId) => {
                setSelectedChatPeerId(peerId);
                setActiveTab('messenger');
              }}
              onQuickSendFiles={(peerId, files) => {
                mesh.sendFiles(files, [peerId], 'full', true);
                setSelectedChatPeerId(peerId);
                setActiveTab('messenger');
              }}
              onCallPeer={(peer) => {
                mesh.startVoiceCall(peer);
                setActiveTab('voice');
              }}
              onWatchMirror={(peerId) => {
                mesh.requestViewScreen(peerId);
                setActiveTab('screen');
              }}
              onEditProfile={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'messenger' && (
            <MessengerDropView
              selfId={mesh.selfId}
              peers={mesh.peers}
              messages={mesh.messages}
              transfers={mesh.transfers}
              selectedPeerId={selectedChatPeerId}
              defaultAccess={mesh.defaultAccess}
              peerPermissions={mesh.peerPermissions}
              onSelectPeer={setSelectedChatPeerId}
              onSendMessage={mesh.sendChatMessage}
              onSendFiles={(files, toIds, permission) =>
                mesh.sendFiles(files, toIds, permission, true)
              }
              onTogglePauseTransfer={mesh.togglePauseTransfer}
              onCancelTransfer={mesh.cancelTransfer}
              onClearHistory={mesh.clearTransferHistory}
            />
          )}

          {activeTab === 'screen' && (
            <ScreenMirrorView
              selfId={mesh.selfId}
              peers={mesh.peers}
              localScreenStream={mesh.localScreenStream}
              localShareMode={mesh.localShareMode}
              screenAllowControl={mesh.screenAllowControl}
              remoteScreenStream={mesh.remoteScreenStream}
              viewingHostId={mesh.viewingHostId}
              remotePointers={mesh.remotePointers}
              lastRemoteClipboard={mesh.lastRemoteClipboard}
              onStartShare={mesh.startScreenShare}
              onStopShare={mesh.stopScreenShare}
              onUpdateAllowControl={mesh.updateScreenControlPermission}
              onRequestView={mesh.requestViewScreen}
              onStopViewing={mesh.stopViewingScreen}
              onSendRemoteInput={mesh.sendRemoteScreenInput}
            />
          )}

          {activeTab === 'voice' && (
            <VoiceCallView
              selfId={mesh.selfId}
              peers={mesh.peers}
              defaultAccess={mesh.defaultAccess}
              peerPermissions={mesh.peerPermissions}
              activeCall={mesh.activeCall}
              micLevel={mesh.micLevel}
              speakerVolume={speakerVolume}
              onChangeSpeakerVolume={setSpeakerVolume}
              onStartCall={mesh.startVoiceCall}
              onHangup={mesh.hangupVoiceCall}
              onToggleMute={mesh.toggleCallMute}
            />
          )}

          {activeTab === 'music' && (
            <MusicSyncView
              musicState={mesh.musicState}
              serverTimeOffsetMs={mesh.serverTimeOffsetMs}
              onControlMusic={mesh.controlMusic}
              onUploadTrack={mesh.uploadMusicTrack}
            />
          )}

          {activeTab === 'sync' && (
            <FileSyncView
              selfId={mesh.selfId}
              peers={mesh.peers}
              syncFiles={mesh.syncFiles}
              onUploadFiles={mesh.uploadSyncFiles}
              onDeleteFile={mesh.deleteSyncFile}
              onUpdateFilePolicy={mesh.updateSyncFilePolicy}
              getDownloadUrl={mesh.getSyncDownloadUrl}
            />
          )}

          {activeTab === 'settings' && (
            <DeviceSettingsView
              userName={mesh.userName}
              deviceName={mesh.deviceName}
              platform={mesh.platform}
              browser={mesh.browser}
              roomId={mesh.roomId}
              autoRoomId={mesh.autoRoomId}
              customRoomId={mesh.customRoomId}
              clientIp={mesh.clientIp}
              onSaveProfile={mesh.updateProfile}
              onSwitchRoom={mesh.switchRoom}
              bgService={bgService}
            />
          )}
        </main>
      </div>

      {/* Subtle Toast Notifications */}
      {mesh.notices.length > 0 && (
        <div className="fixed bottom-16 right-4 z-50 flex flex-col gap-2 max-w-xs lg:bottom-4">
          {mesh.notices.map((n) => (
            <div
              key={n.id}
              role="status"
              className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-sm ${
                n.level === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : n.level === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-800'
              }`}
            >
              <span>{n.text}</span>
              <button
                type="button"
                onClick={() => mesh.dismissNotice(n.id)}
                className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
