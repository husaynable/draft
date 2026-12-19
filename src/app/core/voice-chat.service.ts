import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

export type VoiceUser = 'hus' | 'saidhus';

export type VoiceStatus =
  | 'idle'
  | 'joining'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface VoicePresenceMeta {
  owner: VoiceUser;
  inVoice: boolean;
  muted: boolean;
  sessionId?: string;
}

export type VoiceSignalMessage =
  | { type: 'ready'; from: VoiceUser; sessionId: string }
  | { type: 'ready-ack'; from: VoiceUser; sessionId: string }
  | { type: 'offer'; from: VoiceUser; sessionId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; from: VoiceUser; sessionId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; from: VoiceUser; sessionId: string; candidate: RTCIceCandidateInit }
  | { type: 'mute-state'; from: VoiceUser; sessionId: string; muted: boolean }
  | { type: 'bye'; from: VoiceUser; sessionId: string };

export interface TurnEnvConfig {
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
}

export const GLOBAL_VOICE_ROOM_ID = 'global';

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['stun:stun2.l.google.com:19302'] },
];

const SPEAKING_RMS_THRESHOLD = 0.025;
const SPEAKING_POLL_MS = 120;
const RESUME_COOLDOWN_MS = 750;

export function isVoiceInitiator(user: VoiceUser): boolean {
  return user === 'hus';
}

export function getVoiceOpponent(user: VoiceUser): VoiceUser {
  return user === 'hus' ? 'saidhus' : 'hus';
}

export function buildVoiceChannelName(roomId: string | number = GLOBAL_VOICE_ROOM_ID): string {
  return typeof roomId === 'number' ? `draft-voice:gw-${roomId}` : `draft-voice:${roomId}`;
}

export function buildVoiceIceServers(env?: TurnEnvConfig): RTCIceServer[] {
  const servers: RTCIceServer[] = DEFAULT_STUN_SERVERS.map((s) => ({ ...s }));
  const rawUrls = (env?.turnUrl ?? '').trim();
  if (!rawUrls) {
    return servers;
  }

  const urls = rawUrls
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  if (urls.length > 0) {
    const turnServer: RTCIceServer = { urls };
    if (env?.turnUsername?.trim()) {
      turnServer.username = env.turnUsername.trim();
    }
    if (env?.turnCredential?.trim()) {
      turnServer.credential = env.turnCredential.trim();
    }
    servers.push(turnServer);
  }

  return servers;
}

export function mapVoiceMediaError(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Доступ к микрофону запрещён. Разрешите микрофон в настройках браузера.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Микрофон не найден. Подключите гарнитуру или проверьте настройки устройства.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Микрофон занят другим приложением.';
  }
  if (name === 'SecurityError') {
    return 'Голосовой чат требует защищённого соединения (HTTPS).';
  }
  const msg = error instanceof Error ? error.message : '';
  return msg ? `Ошибка голосового чата: ${msg}` : 'Не удалось подключить микрофон.';
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

@Injectable({
  providedIn: 'root',
})
export class VoiceChatService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly supabaseService = inject(SupabaseService);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  // Public reactive state
  readonly status = signal<VoiceStatus>('idle');
  readonly isMuted = signal(false);
  readonly isDeafened = signal(false);
  readonly opponentInVoice = signal(false);
  readonly opponentMuted = signal(false);
  readonly localSpeaking = signal(false);
  readonly remoteSpeaking = signal(false);
  readonly remoteAudioBlocked = signal(false);
  readonly error = signal<string | null>(null);

  readonly isJoined = computed(() => {
    const s = this.status();
    return (
      s === 'joining' ||
      s === 'waiting' ||
      s === 'connecting' ||
      s === 'connected' ||
      s === 'reconnecting'
    );
  });

  readonly isSupported = computed(() => {
    if (!this.isBrowser) return false;
    return (
      typeof RTCPeerConnection !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia)
    );
  });

  private watchedRoomKey: string | null = null;
  private currentUser: VoiceUser | null = null;
  private channel: RealtimeChannel | null = null;
  private channelSubscribed = false;
  private channelReadyPromise: Promise<void> | null = null;

  private sessionId: string | null = null;
  private remoteSessionId: string | null = null;
  private peerConnection: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  private audioContext: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private remoteAnalyser: AnalyserNode | null = null;
  private speakingTimer: ReturnType<typeof setInterval> | null = null;

  private lifecycleListenersAttached = false;
  private lastResumeAt = 0;

  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      // Save battery & avoid background throttling while keeping WebRTC audio + MediaSession alive
      this.stopSpeakingMonitorLoop();
      this.localSpeaking.set(false);
      this.remoteSpeaking.set(false);
      return;
    }

    if (document.visibilityState === 'visible') {
      void this.handleForegroundResume();
    }
  };

  private readonly handleWindowResume = () => {
    void this.handleForegroundResume();
  };

  private readonly handleBeforeUnload = () => {
    // Only send graceful bye when tab is actually closing/reloading, NOT when switching apps
    const user = this.currentUser;
    const sid = this.sessionId;
    if (user && sid && this.channel && this.channelSubscribed) {
      this.sendSignal({ type: 'bye', from: user, sessionId: sid });
    }
  };

  /**
   * Passively watches the global league voice room across all pages so the user sees when
   * their opponent joins voice from anywhere in the app. Does NOT request microphone permission.
   */
  watchRoom(user: VoiceUser, roomId: string | number = GLOBAL_VOICE_ROOM_ID): void {
    if (!this.isBrowser) return;
    if (typeof this.supabaseService.supabase?.channel !== 'function') return;

    const roomKey = buildVoiceChannelName(roomId);
    if (
      this.watchedRoomKey === roomKey &&
      this.currentUser === user &&
      this.channel &&
      this.isChannelHealthy()
    ) {
      return;
    }

    if (this.watchedRoomKey !== roomKey || this.currentUser !== user) {
      if (this.isJoined()) {
        this.leave();
      }
      this.opponentInVoice.set(false);
      this.opponentMuted.set(false);
    }

    this.teardownChannel();
    this.attachLifecycleListeners();

    this.watchedRoomKey = roomKey;
    this.currentUser = user;
    this.subscribeRoomChannel(roomKey, user);
  }

  /**
   * Requests microphone access inside the user gesture and joins the global WebRTC voice call.
   */
  async join(user: VoiceUser, roomId: string | number = GLOBAL_VOICE_ROOM_ID): Promise<void> {
    if (!this.isBrowser) return;
    if (this.isJoined()) return;

    if (!this.isSupported()) {
      this.error.set('Ваш браузер не поддерживает голосовой чат (WebRTC).');
      this.status.set('error');
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      this.error.set('Голосовой чат работает только через HTTPS или localhost.');
      this.status.set('error');
      return;
    }

    this.error.set(null);
    this.remoteAudioBlocked.set(false);

    // Ensure the room channel is active before transitioning into 'joining'
    this.watchRoom(user, roomId);
    this.status.set('joining');
    this.ensureRemoteAudioElement();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      // User may have clicked leave/logged out while permission dialog was open
      if (this.status() !== 'joining') {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.localStream = stream;
      this.isMuted.set(false);
      this.sessionId = generateSessionId();
      this.remoteSessionId = null;

      this.setupLocalAudioMonitor(stream);
      this.activateMediaSession(user);

      if (this.channelReadyPromise && !this.channelSubscribed) {
        await this.channelReadyPromise;
      }

      if (this.status() !== 'joining') {
        this.cleanupCallResources();
        return;
      }

      await this.trackCurrentPresence();
      this.status.set('waiting');

      // Announce readiness to opponent
      this.sendSignal({
        type: 'ready',
        from: user,
        sessionId: this.sessionId,
      });

      // If opponent was already present in the voice room and we are initiator, start offer right away
      this.syncPresenceState();
      if (this.opponentInVoice() && isVoiceInitiator(user)) {
        await this.initiateOffer();
      }
    } catch (err) {
      this.cleanupCallResources();
      this.error.set(mapVoiceMediaError(err));
      this.status.set('error');
    }
  }

  /**
   * Leaves the active voice call and releases the microphone, while keeping passive room presence active.
   */
  leave(): void {
    const user = this.currentUser;
    const sid = this.sessionId;
    if (user && sid && this.channel && this.channelSubscribed) {
      this.sendSignal({ type: 'bye', from: user, sessionId: sid });
    }

    this.cleanupCallResources();
    this.status.set('idle');
    this.isMuted.set(false);
    this.isDeafened.set(false);
    this.localSpeaking.set(false);
    this.remoteSpeaking.set(false);
    this.remoteAudioBlocked.set(false);
    this.error.set(null);

    if (this.channel && this.channelSubscribed) {
      void this.trackCurrentPresence();
    }
  }

  /**
   * Full teardown when logging out or destroying the root app.
   */
  leaveAndUnwatch(): void {
    this.leave();
    this.detachLifecycleListeners();
    this.teardownChannel();
    this.removeRemoteAudioElement();
    this.watchedRoomKey = null;
    this.currentUser = null;
    this.opponentInVoice.set(false);
    this.opponentMuted.set(false);
  }

  toggleMute(): void {
    if (!this.isJoined()) return;
    const nextMuted = !this.isMuted();
    this.isMuted.set(nextMuted);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    if (nextMuted) {
      this.localSpeaking.set(false);
    }

    if (this.currentUser && this.sessionId) {
      this.sendSignal({
        type: 'mute-state',
        from: this.currentUser,
        sessionId: this.sessionId,
        muted: nextMuted,
      });
      void this.trackCurrentPresence();
    }
  }

  toggleDeafen(): void {
    if (!this.isJoined()) return;
    const nextDeafened = !this.isDeafened();
    this.isDeafened.set(nextDeafened);
    if (this.remoteAudioEl) {
      this.remoteAudioEl.muted = nextDeafened;
    }
    if (nextDeafened) {
      this.remoteSpeaking.set(false);
    }
  }

  async resumeRemoteAudio(): Promise<void> {
    if (!this.remoteAudioEl) return;
    try {
      this.remoteAudioEl.muted = this.isDeafened();
      await this.remoteAudioEl.play();
      this.remoteAudioBlocked.set(false);
    } catch {
      this.remoteAudioBlocked.set(true);
    }
  }

  async reconnect(): Promise<void> {
    if (!this.isJoined() || !this.currentUser) return;
    this.error.set(null);

    if (this.watchedRoomKey && (!this.channel || !this.isChannelHealthy())) {
      this.teardownChannel();
      this.subscribeRoomChannel(this.watchedRoomKey, this.currentUser);
      if (this.channelReadyPromise) {
        await this.channelReadyPromise;
      }
    }

    this.closePeerConnection();
    this.remoteSessionId = null;

    if (isVoiceInitiator(this.currentUser)) {
      await this.initiateOffer();
    } else if (this.sessionId) {
      this.status.set('connecting');
      this.sendSignal({
        type: 'ready',
        from: this.currentUser,
        sessionId: this.sessionId,
      });
    }
  }

  dismissError(): void {
    this.error.set(null);
    if (this.status() === 'error') {
      this.status.set('idle');
    }
  }

  /**
   * Called when returning from another smartphone app, unlocking screen, or regaining network.
   * Keeps active calls alive by resuming audio playback, reviving dropped Realtime channels,
   * and restarting ICE if the network changed (e.g. Wi-Fi <-> 5G).
   */
  async handleForegroundResume(options?: { force?: boolean }): Promise<void> {
    if (!this.isBrowser || !this.watchedRoomKey || !this.currentUser) return;

    const now = Date.now();
    if (!options?.force && now - this.lastResumeAt < RESUME_COOLDOWN_MS) {
      return;
    }
    this.lastResumeAt = now;

    // 1. Revive Supabase Realtime signaling channel if OS suspended WebSocket while backgrounded
    if (!this.channel || !this.isChannelHealthy()) {
      this.teardownChannel();
      this.subscribeRoomChannel(this.watchedRoomKey, this.currentUser);
      if (this.channelReadyPromise) {
        await this.channelReadyPromise;
      }
    }

    if (!this.isJoined()) {
      return;
    }

    // 2. Resume Web Audio speaking indicator loop
    if (this.audioContext && this.audioContext.state === 'suspended') {
      void this.audioContext.resume().catch(() => undefined);
    }
    if (this.localAnalyser || this.remoteAnalyser) {
      this.ensureSpeakingMonitorLoop();
    }

    // 3. Re-ensure remote <audio> element is playing (in case another app temporarily took audio focus)
    if (this.remoteAudioEl && this.remoteStream && this.remoteAudioEl.paused) {
      await this.resumeRemoteAudio();
    }

    // 4. Check PeerConnection health and recover if network switched while in another app
    const pc = this.peerConnection;
    const isBroken =
      pc !== null &&
      (pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected' ||
        pc.iceConnectionState === 'failed' ||
        pc.iceConnectionState === 'disconnected');

    if (isBroken) {
      this.status.set('reconnecting');
      if (isVoiceInitiator(this.currentUser)) {
        await this.initiateOffer({ iceRestart: true });
      } else if (this.sessionId) {
        this.sendSignal({
          type: 'ready',
          from: this.currentUser,
          sessionId: this.sessionId,
        });
      }
    } else if (!pc && this.opponentInVoice() && isVoiceInitiator(this.currentUser)) {
      await this.initiateOffer();
    }
  }

  // ---- Channel & Lifecycle helpers ----

  private subscribeRoomChannel(roomKey: string, user: VoiceUser): void {
    const channel = this.supabaseService.supabase.channel(roomKey, {
      config: {
        broadcast: { self: false },
        presence: { key: user },
      },
    });

    channel
      .on('broadcast', { event: 'voice-signal' }, (msg) => {
        const payload = (msg as { payload?: VoiceSignalMessage } | null)?.payload;
        if (payload) {
          void this.handleSignal(payload);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        this.syncPresenceState();
      });

    this.channel = channel;
    this.channelSubscribed = false;

    this.channelReadyPromise = new Promise<void>((resolve) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.channelSubscribed = true;
          void this.trackCurrentPresence();
          resolve();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.channelSubscribed = false;
          resolve();
        }
      });
    });
  }

  private isChannelHealthy(): boolean {
    if (!this.channel) return false;
    const channelState = (this.channel as { state?: string }).state;
    if (channelState === 'closed' || channelState === 'errored' || channelState === 'leaving') {
      return false;
    }
    return this.channelSubscribed || channelState === 'joining' || channelState === 'joined';
  }

  private attachLifecycleListeners(): void {
    if (!this.isBrowser || this.lifecycleListenersAttached) return;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('focus', this.handleWindowResume);
    window.addEventListener('online', this.handleWindowResume);
    window.addEventListener('beforeunload', this.handleBeforeUnload);
    this.lifecycleListenersAttached = true;
  }

  private detachLifecycleListeners(): void {
    if (!this.isBrowser || !this.lifecycleListenersAttached) return;
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('focus', this.handleWindowResume);
    window.removeEventListener('online', this.handleWindowResume);
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    this.lifecycleListenersAttached = false;
  }

  // ---- MediaSession API (keeps audio alive in mobile background + shows OS call bar) ----

  private activateMediaSession(user: VoiceUser): void {
    if (!this.isBrowser || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      const opponentLabel = user === 'hus' ? 'Сайд-Хусайн' : 'Хусайн';
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'Голосовой чат · EPL Draft',
          artist: `На связи с ${opponentLabel}`,
          album: 'EPL Fantasy Draft',
        });
      }
      navigator.mediaSession.playbackState = 'playing';
      navigator.mediaSession.setActionHandler('play', () => {
        void this.resumeRemoteAudio();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        // Keep background audio running if OS sends a pause; user controls mute/leave in app
        if (this.isJoined() && !this.isMuted()) {
          this.toggleMute();
        }
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        this.leave();
      });
    } catch {
      // Ignore unsupported MediaSession action errors on older browsers
    }
  }

  private clearMediaSession(): void {
    if (!this.isBrowser || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('stop', null);
    } catch {
      // Ignore cleanup errors
    }
  }

  // ---- Signaling & WebRTC internals ----

  private async handleSignal(msg: VoiceSignalMessage): Promise<void> {
    const me = this.currentUser;
    if (!me || msg.from === me) return;

    if (msg.type === 'bye') {
      if (this.remoteSessionId === null || this.remoteSessionId === msg.sessionId) {
        this.remoteSessionId = null;
        this.opponentMuted.set(false);
        this.remoteSpeaking.set(false);
        this.closePeerConnection();
        if (this.isJoined()) {
          this.status.set('waiting');
        }
      }
      return;
    }

    if (msg.type === 'mute-state') {
      this.opponentMuted.set(msg.muted);
      if (msg.muted) {
        this.remoteSpeaking.set(false);
      }
      return;
    }

    // All negotiation messages below only apply if we are actively joined
    if (!this.isJoined() || !this.localStream || !this.sessionId) {
      return;
    }

    if (msg.type === 'ready' || msg.type === 'ready-ack') {
      this.opponentInVoice.set(true);

      if (isVoiceInitiator(me)) {
        const alreadyNegotiatingSameSession =
          this.remoteSessionId === msg.sessionId &&
          this.peerConnection !== null &&
          this.peerConnection.connectionState !== 'failed' &&
          this.peerConnection.connectionState !== 'disconnected' &&
          this.peerConnection.connectionState !== 'closed';

        if (!alreadyNegotiatingSameSession) {
          this.remoteSessionId = msg.sessionId;
          await this.initiateOffer();
        }
      } else if (msg.type === 'ready') {
        this.remoteSessionId = msg.sessionId;
        this.sendSignal({
          type: 'ready-ack',
          from: me,
          sessionId: this.sessionId,
        });
      }
      return;
    }

    if (msg.type === 'offer') {
      this.remoteSessionId = msg.sessionId;
      await this.handleIncomingOffer(msg.sdp);
      return;
    }

    if (msg.type === 'answer') {
      if (!this.peerConnection || this.peerConnection.signalingState !== 'have-local-offer') {
        return;
      }
      try {
        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        await this.flushPendingIceCandidates();
      } catch (err) {
        console.error('Failed to apply WebRTC answer:', err);
      }
      return;
    }

    if (msg.type === 'ice') {
      if (this.remoteSessionId && msg.sessionId !== this.remoteSessionId) {
        return;
      }
      if (this.peerConnection && this.peerConnection.remoteDescription) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } catch (err) {
          console.error('Failed to add ICE candidate:', err);
        }
      } else {
        this.pendingIceCandidates.push(msg.candidate);
      }
    }
  }

  private async initiateOffer(options?: { iceRestart?: boolean }): Promise<void> {
    if (!this.localStream || !this.currentUser || !this.sessionId) return;

    const canIceRestart =
      options?.iceRestart === true &&
      this.peerConnection !== null &&
      this.peerConnection.signalingState === 'stable';

    const pc = canIceRestart ? this.peerConnection! : this.createFreshPeerConnection();
    this.status.set(canIceRestart ? 'reconnecting' : 'connecting');

    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        ...(canIceRestart ? { iceRestart: true } : {}),
      });
      await pc.setLocalDescription(offer);
      this.sendSignal({
        type: 'offer',
        from: this.currentUser,
        sessionId: this.sessionId,
        sdp: offer,
      });
    } catch (err) {
      console.error('Failed to create WebRTC offer:', err);
      this.error.set('Не удалось установить голосовое соединение.');
    }
  }

  private async handleIncomingOffer(sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.localStream || !this.currentUser || !this.sessionId) return;

    // Reuse existing PeerConnection for seamless ICE restarts when already stable
    const pc =
      this.peerConnection && this.peerConnection.signalingState === 'stable'
        ? this.peerConnection
        : this.createFreshPeerConnection();
    this.status.set('connecting');

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIceCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.sendSignal({
        type: 'answer',
        from: this.currentUser,
        sessionId: this.sessionId,
        sdp: answer,
      });
    } catch (err) {
      console.error('Failed to handle incoming WebRTC offer:', err);
      this.error.set('Не удалось принять голосовое соединение.');
    }
  }

  private createFreshPeerConnection(): RTCPeerConnection {
    this.closePeerConnection();
    return this.createPeerConnection();
  }

  private createPeerConnection(): RTCPeerConnection {
    const iceServers = buildVoiceIceServers({
      turnUrl: import.meta.env?.['VITE_TURN_URL'],
      turnUsername: import.meta.env?.['VITE_TURN_USERNAME'],
      turnCredential: import.meta.env?.['VITE_TURN_CREDENTIAL'],
    });

    const pc = new RTCPeerConnection({ iceServers });
    this.peerConnection = pc;
    this.pendingIceCandidates = [];

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.isMuted();
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && this.currentUser && this.sessionId) {
        this.sendSignal({
          type: 'ice',
          from: this.currentUser,
          sessionId: this.sessionId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams?.[0] ?? new MediaStream([event.track]);
      this.attachRemoteStream(stream);
    };

    pc.onconnectionstatechange = () => {
      if (this.peerConnection !== pc || !this.isJoined()) return;
      const state = pc.connectionState;
      if (state === 'connected') {
        this.clearReconnectTimer();
        this.error.set(null);
        this.status.set('connected');
      } else if (state === 'connecting') {
        this.status.set('connecting');
      } else if (state === 'disconnected') {
        this.status.set('reconnecting');
        this.scheduleAutoReconnect();
      } else if (state === 'failed') {
        this.status.set('reconnecting');
        this.scheduleAutoReconnect(500);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (this.peerConnection !== pc || !this.isJoined()) return;
      const iceState = pc.iceConnectionState;
      if (iceState === 'connected' || iceState === 'completed') {
        this.clearReconnectTimer();
        this.error.set(null);
        this.status.set('connected');
      } else if (iceState === 'failed') {
        this.status.set('reconnecting');
        this.scheduleAutoReconnect(500);
      }
    };

    return pc;
  }

  private async flushPendingIceCandidates(): Promise<void> {
    if (!this.peerConnection || !this.peerConnection.remoteDescription) return;
    const queued = this.pendingIceCandidates;
    this.pendingIceCandidates = [];
    for (const candidate of queued) {
      try {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error('Failed to add queued ICE candidate:', err);
      }
    }
  }

  private scheduleAutoReconnect(delayMs = 2500): void {
    this.clearReconnectTimer();
    if (!this.isJoined() || !this.opponentInVoice() || !this.currentUser) return;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.isJoined() || !this.opponentInVoice() || !this.currentUser) return;
      if (this.status() === 'connected') return;

      if (isVoiceInitiator(this.currentUser)) {
        void this.initiateOffer({ iceRestart: true });
      }
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /**
   * Mounts a real hidden <audio> element into document.body so iOS Safari and Android Chrome
   * keep remote WebRTC audio playing when switching to other smartphone apps.
   */
  private ensureRemoteAudioElement(): void {
    if (!this.isBrowser || this.remoteAudioEl) return;
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('aria-hidden', 'true');
    audio.muted = this.isDeafened();
    audio.style.position = 'fixed';
    audio.style.width = '0';
    audio.style.height = '0';
    audio.style.opacity = '0';
    audio.style.pointerEvents = 'none';
    document.body?.appendChild(audio);
    this.remoteAudioEl = audio;
  }

  private removeRemoteAudioElement(): void {
    if (!this.remoteAudioEl) return;
    this.remoteAudioEl.srcObject = null;
    this.remoteAudioEl.remove();
    this.remoteAudioEl = null;
  }

  private attachRemoteStream(stream: MediaStream): void {
    this.remoteStream = stream;
    this.ensureRemoteAudioElement();

    if (this.remoteAudioEl) {
      this.remoteAudioEl.srcObject = stream;
      this.remoteAudioEl.muted = this.isDeafened();
      const playPromise = this.remoteAudioEl.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => this.remoteAudioBlocked.set(false))
          .catch(() => this.remoteAudioBlocked.set(true));
      }
    }

    this.setupRemoteAudioMonitor(stream);
  }

  private setupLocalAudioMonitor(stream: MediaStream): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.audioContext) {
        this.audioContext = new AudioCtx();
      }
      if (this.audioContext.state === 'suspended') {
        void this.audioContext.resume();
      }

      const source = this.audioContext.createMediaStreamSource(stream);
      const analyser = this.audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.localAnalyser = analyser;
      if (document.visibilityState !== 'hidden') {
        this.ensureSpeakingMonitorLoop();
      }
    } catch {
      // Speaking indicator is decorative; never block voice chat if Web Audio fails
    }
  }

  private setupRemoteAudioMonitor(stream: MediaStream): void {
    try {
      if (!this.audioContext) return;
      const source = this.audioContext.createMediaStreamSource(stream);
      const analyser = this.audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.remoteAnalyser = analyser;
      if (document.visibilityState !== 'hidden') {
        this.ensureSpeakingMonitorLoop();
      }
    } catch {
      // Ignore Web Audio failures
    }
  }

  private ensureSpeakingMonitorLoop(): void {
    if (this.speakingTimer) return;
    const buffer = new Uint8Array(256);

    const computeRms = (analyser: AnalyserNode): number => {
      analyser.getByteTimeDomainData(buffer);
      let sum = 0;
      for (const sample of buffer) {
        const normalized = (sample - 128) / 128;
        sum += normalized * normalized;
      }
      return Math.sqrt(sum / buffer.length);
    };

    this.speakingTimer = setInterval(() => {
      if (this.localAnalyser && !this.isMuted()) {
        this.localSpeaking.set(computeRms(this.localAnalyser) > SPEAKING_RMS_THRESHOLD);
      } else {
        this.localSpeaking.set(false);
      }

      if (this.remoteAnalyser && !this.isDeafened() && !this.opponentMuted()) {
        this.remoteSpeaking.set(computeRms(this.remoteAnalyser) > SPEAKING_RMS_THRESHOLD);
      } else {
        this.remoteSpeaking.set(false);
      }
    }, SPEAKING_POLL_MS);
  }

  private stopSpeakingMonitorLoop(): void {
    if (this.speakingTimer) {
      clearInterval(this.speakingTimer);
      this.speakingTimer = null;
    }
  }

  private syncPresenceState(): void {
    if (!this.channel || !this.currentUser) return;
    const opponent = getVoiceOpponent(this.currentUser);
    const presenceState = this.channel.presenceState?.() as
      | Record<string, VoicePresenceMeta[]>
      | undefined;

    if (!presenceState) return;
    const opponentEntries = presenceState[opponent] ?? [];
    const activeEntry = opponentEntries.find((entry) => entry?.inVoice === true);
    const wasOpponentInVoice = this.opponentInVoice();
    const isNowInVoice = Boolean(activeEntry);

    this.opponentInVoice.set(isNowInVoice);
    this.opponentMuted.set(Boolean(activeEntry?.muted));

    if (wasOpponentInVoice && !isNowInVoice && this.isJoined()) {
      this.remoteSessionId = null;
      this.remoteSpeaking.set(false);
      this.closePeerConnection();
      this.status.set('waiting');
    }
  }

  private async trackCurrentPresence(): Promise<void> {
    if (!this.channel || !this.currentUser || !this.channelSubscribed) return;
    try {
      const payload: VoicePresenceMeta = {
        owner: this.currentUser,
        inVoice: this.isJoined(),
        muted: this.isMuted(),
        ...(this.sessionId ? { sessionId: this.sessionId } : {}),
      };
      await this.channel.track(payload);
    } catch {
      // Ignore transient track failures
    }
  }

  private sendSignal(payload: VoiceSignalMessage): void {
    if (!this.channel || !this.channelSubscribed) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'voice-signal',
      payload,
    });
  }

  private closePeerConnection(): void {
    this.clearReconnectTimer();
    this.pendingIceCandidates = [];
    this.remoteAnalyser = null;
    this.remoteStream = null;
    if (this.remoteAudioEl) {
      this.remoteAudioEl.srcObject = null;
    }
    if (this.peerConnection) {
      this.peerConnection.onicecandidate = null;
      this.peerConnection.ontrack = null;
      this.peerConnection.onconnectionstatechange = null;
      this.peerConnection.oniceconnectionstatechange = null;
      try {
        this.peerConnection.close();
      } catch {
        // Ignore close errors
      }
      this.peerConnection = null;
    }
  }

  private cleanupCallResources(): void {
    this.closePeerConnection();
    this.clearMediaSession();
    this.sessionId = null;
    this.remoteSessionId = null;

    this.stopSpeakingMonitorLoop();
    this.localAnalyser = null;
    this.remoteAnalyser = null;
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop());
      this.localStream = null;
    }
  }

  private teardownChannel(): void {
    if (!this.channel) return;
    const ch = this.channel;
    this.channel = null;
    this.channelSubscribed = false;
    this.channelReadyPromise = null;

    const client = this.supabaseService.supabase as {
      removeChannel?: (channel: RealtimeChannel) => unknown;
    };
    if (typeof client.removeChannel === 'function') {
      void client.removeChannel(ch);
    } else {
      void ch.unsubscribe();
    }
  }
}
