import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GLOBAL_VOICE_ROOM_ID,
  VoiceChatService,
  buildVoiceChannelName,
  buildVoiceIceServers,
  getVoiceOpponent,
  isVoiceInitiator,
  mapVoiceMediaError,
  type VoicePresenceMeta,
  type VoiceSignalMessage,
} from './voice-chat.service';
import { SupabaseService } from './supabase.service';

interface MockChannel {
  broadcastHandler: ((msg: { payload?: VoiceSignalMessage }) => void) | null;
  presenceSyncHandler: (() => void) | null;
  presenceStateData: Record<string, VoicePresenceMeta[]>;
  state: string;
  send: ReturnType<typeof vi.fn>;
  track: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  unsubscribe: ReturnType<typeof vi.fn>;
}

class MockRTCPeerConnection {
  static instances: MockRTCPeerConnection[] = [];

  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  signalingState: RTCSignalingState = 'stable';
  connectionState: RTCPeerConnectionState = 'new';
  iceConnectionState: RTCIceConnectionState = 'new';

  onicecandidate: ((event: { candidate: { toJSON: () => RTCIceCandidateInit } | null }) => void) | null =
    null;
  ontrack: ((event: { streams: MediaStream[]; track: MediaStreamTrack }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;

  addedTracks: MediaStreamTrack[] = [];
  addedIceCandidates: RTCIceCandidateInit[] = [];
  createOfferCalls: (RTCOfferOptions | undefined)[] = [];
  closed = false;

  constructor(public config?: RTCConfiguration) {
    MockRTCPeerConnection.instances.push(this);
  }

  addTrack(track: MediaStreamTrack) {
    this.addedTracks.push(track);
  }

  async createOffer(options?: RTCOfferOptions): Promise<RTCSessionDescriptionInit> {
    this.createOfferCalls.push(options);
    return { type: 'offer', sdp: options?.iceRestart ? 'mock-ice-restart-sdp' : 'mock-offer-sdp' };
  }

  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'answer', sdp: 'mock-answer-sdp' };
  }

  async setLocalDescription(desc: RTCSessionDescriptionInit) {
    this.localDescription = desc;
    this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
  }

  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    this.remoteDescription = desc;
    this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
  }

  async addIceCandidate(candidate: RTCIceCandidateInit) {
    this.addedIceCandidates.push(candidate);
  }

  close() {
    this.closed = true;
    this.connectionState = 'closed';
  }
}

describe('VoiceChatService pure helpers', () => {
  it('assigns hus as deterministic initiator, resolves opponent, and formats channel names', () => {
    expect(isVoiceInitiator('hus')).toBe(true);
    expect(isVoiceInitiator('saidhus')).toBe(false);
    expect(getVoiceOpponent('hus')).toBe('saidhus');
    expect(getVoiceOpponent('saidhus')).toBe('hus');
    expect(buildVoiceChannelName()).toBe(`draft-voice:${GLOBAL_VOICE_ROOM_ID}`);
    expect(buildVoiceChannelName(14)).toBe('draft-voice:gw-14');
  });

  it('builds default STUN servers and appends optional TURN relay servers', () => {
    const stunOnly = buildVoiceIceServers();
    expect(stunOnly.length).toBeGreaterThanOrEqual(2);
    expect(stunOnly.some((s) => JSON.stringify(s.urls).includes('stun.l.google.com'))).toBe(true);

    const withTurn = buildVoiceIceServers({
      turnUrl: 'turn:turn1.example.com:3478, turns:turn2.example.com:5349',
      turnUsername: 'draft-user',
      turnCredential: 'secret',
    });
    expect(withTurn).toHaveLength(stunOnly.length + 1);
    expect(withTurn[withTurn.length - 1]).toEqual({
      urls: ['turn:turn1.example.com:3478', 'turns:turn2.example.com:5349'],
      username: 'draft-user',
      credential: 'secret',
    });
  });

  it('maps browser microphone errors to friendly Russian messages', () => {
    expect(mapVoiceMediaError({ name: 'NotAllowedError' })).toContain('запрещён');
    expect(mapVoiceMediaError({ name: 'NotFoundError' })).toContain('не найден');
    expect(mapVoiceMediaError({ name: 'NotReadableError' })).toContain('занят');
    expect(mapVoiceMediaError({ name: 'SecurityError' })).toContain('HTTPS');
  });
});

describe('VoiceChatService WebRTC & Supabase Realtime signaling', () => {
  let service: VoiceChatService;
  let mockChannel: MockChannel;
  let mockSupabaseChannelSpy: ReturnType<typeof vi.fn>;
  let mockTrack: { enabled: boolean; stop: ReturnType<typeof vi.fn>; kind: string };
  let originalRTCPeerConnection: typeof globalThis.RTCPeerConnection;
  let originalRTCSessionDescription: typeof globalThis.RTCSessionDescription;
  let originalRTCIceCandidate: typeof globalThis.RTCIceCandidate;
  let originalMediaDevices: MediaDevices | undefined;

  beforeEach(() => {
    MockRTCPeerConnection.instances = [];
    mockTrack = { enabled: true, stop: vi.fn(), kind: 'audio' };

    mockChannel = {
      broadcastHandler: null,
      presenceSyncHandler: null,
      presenceStateData: {},
      state: 'joined',
      send: vi.fn().mockResolvedValue('ok'),
      track: vi.fn().mockResolvedValue('ok'),
      unsubscribe: vi.fn().mockResolvedValue('ok'),
      on: vi.fn((type: string, _filter: unknown, cb: unknown) => {
        if (type === 'broadcast') {
          mockChannel.broadcastHandler = cb as (msg: { payload?: VoiceSignalMessage }) => void;
        } else if (type === 'presence') {
          mockChannel.presenceSyncHandler = cb as () => void;
        }
        return mockChannel;
      }),
      subscribe: vi.fn((cb?: (status: string) => void) => {
        cb?.('SUBSCRIBED');
        return mockChannel;
      }),
    };

    mockSupabaseChannelSpy = vi.fn().mockReturnValue({
      ...mockChannel,
      get state() {
        return mockChannel.state;
      },
      presenceState: () => mockChannel.presenceStateData,
      on: mockChannel.on,
      subscribe: mockChannel.subscribe,
      send: mockChannel.send,
      track: mockChannel.track,
      unsubscribe: mockChannel.unsubscribe,
    });

    const mockSupabase = {
      supabase: {
        channel: mockSupabaseChannelSpy,
        removeChannel: vi.fn(),
      },
    };

    originalRTCPeerConnection = globalThis.RTCPeerConnection;
    originalRTCSessionDescription = globalThis.RTCSessionDescription;
    originalRTCIceCandidate = globalThis.RTCIceCandidate;
    originalMediaDevices = navigator.mediaDevices;

    globalThis.RTCPeerConnection = MockRTCPeerConnection as unknown as typeof RTCPeerConnection;
    globalThis.RTCSessionDescription = function (d: RTCSessionDescriptionInit) {
      return d;
    } as unknown as typeof RTCSessionDescription;
    globalThis.RTCIceCandidate = function (c: RTCIceCandidateInit) {
      return c;
    } as unknown as typeof RTCIceCandidate;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [mockTrack],
          getAudioTracks: () => [mockTrack],
        }),
      },
    });

    TestBed.configureTestingModule({
      providers: [
        VoiceChatService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: SupabaseService, useValue: mockSupabase },
      ],
    });

    service = TestBed.inject(VoiceChatService);
  });

  afterEach(() => {
    service.leaveAndUnwatch();
    globalThis.RTCPeerConnection = originalRTCPeerConnection;
    globalThis.RTCSessionDescription = originalRTCSessionDescription;
    globalThis.RTCIceCandidate = originalRTCIceCandidate;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
  });

  it('tracks global room presence passively so user sees when opponent joins voice on any page', () => {
    service.watchRoom('hus');
    expect(mockSupabaseChannelSpy).toHaveBeenCalledWith('draft-voice:global', expect.anything());
    expect(service.opponentInVoice()).toBe(false);

    mockChannel.presenceStateData = {
      saidhus: [{ owner: 'saidhus', inVoice: true, muted: true }],
    };
    mockChannel.presenceSyncHandler?.();

    expect(service.opponentInVoice()).toBe(true);
    expect(service.opponentMuted()).toBe(true);
  });

  it('initiates offer when hus receives ready from saidhus, buffers ICE until answer, and connects', async () => {
    await service.join('hus');
    expect(service.status()).toBe('waiting');
    // Remote <audio> element should be mounted into document.body for mobile background playback
    expect(document.body.querySelectorAll('audio[playsinline="true"]').length).toBe(1);

    mockChannel.broadcastHandler?.({
      payload: { type: 'ready', from: 'saidhus', sessionId: 'peer-1' },
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(MockRTCPeerConnection.instances).toHaveLength(1);
    const pc = MockRTCPeerConnection.instances[0];
    expect(pc.localDescription).toEqual({ type: 'offer', sdp: 'mock-offer-sdp' });

    // ICE candidate arrives BEFORE answer -> buffered
    mockChannel.broadcastHandler?.({
      payload: {
        type: 'ice',
        from: 'saidhus',
        sessionId: 'peer-1',
        candidate: { candidate: 'candidate:early' },
      },
    });
    await Promise.resolve();
    expect(pc.addedIceCandidates).toHaveLength(0);

    // Answer arrives -> remote description applied and buffered ICE flushed
    mockChannel.broadcastHandler?.({
      payload: {
        type: 'answer',
        from: 'saidhus',
        sessionId: 'peer-1',
        sdp: { type: 'answer', sdp: 'mock-answer-sdp' },
      },
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(pc.remoteDescription).toEqual({ type: 'answer', sdp: 'mock-answer-sdp' });
    expect(pc.addedIceCandidates).toEqual([{ candidate: 'candidate:early' }]);

    pc.connectionState = 'connected';
    pc.onconnectionstatechange?.();
    expect(service.status()).toBe('connected');
  });

  it('keeps call alive while backgrounded and triggers ICE restart + channel recovery on foreground resume', async () => {
    await service.join('hus');
    mockChannel.broadcastHandler?.({
      payload: { type: 'ready', from: 'saidhus', sessionId: 'peer-1' },
    });
    await Promise.resolve();
    await Promise.resolve();

    const pc = MockRTCPeerConnection.instances[0];
    mockChannel.broadcastHandler?.({
      payload: {
        type: 'answer',
        from: 'saidhus',
        sessionId: 'peer-1',
        sdp: { type: 'answer', sdp: 'mock-answer-sdp' },
      },
    });
    await Promise.resolve();
    await Promise.resolve();

    pc.connectionState = 'connected';
    pc.onconnectionstatechange?.();
    expect(service.status()).toBe('connected');

    // Simulate switching to another smartphone app (visibility hidden) -> call MUST stay active
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.isJoined()).toBe(true);
    expect(mockTrack.stop).not.toHaveBeenCalled();

    // Simulate network drop while in another app + returning to browser
    mockChannel.state = 'closed';
    pc.connectionState = 'disconnected';
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });

    await service.handleForegroundResume({ force: true });

    // Realtime channel re-subscribed and initiator triggered ICE restart offer on existing PC
    expect(mockSupabaseChannelSpy).toHaveBeenCalledTimes(2);
    expect(pc.createOfferCalls).toContainEqual({ offerToReceiveAudio: true, iceRestart: true });
    expect(service.status()).toBe('reconnecting');
  });

  it('mutes microphone track, broadcasts mute-state, and releases tracks & audio element on teardown', async () => {
    await service.join('saidhus');
    expect(mockTrack.enabled).toBe(true);

    service.toggleMute();
    expect(service.isMuted()).toBe(true);
    expect(mockTrack.enabled).toBe(false);
    expect(mockChannel.send).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ type: 'mute-state', from: 'saidhus', muted: true }),
      }),
    );

    service.leaveAndUnwatch();
    expect(service.status()).toBe('idle');
    expect(mockTrack.stop).toHaveBeenCalled();
    expect(document.body.querySelectorAll('audio[playsinline="true"]').length).toBe(0);
  });
});
