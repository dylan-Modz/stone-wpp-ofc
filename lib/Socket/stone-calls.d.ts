export type StoneCallEvent = 'incoming' | 'state' | 'ended'
export type StoneCallMediaEvent = 'peer_mute' | 'mute_requested' | 'inbound_audio' | 'participant_audio' | 'participant_media' | 'inbound_video' | 'inbound_video_rtp' | 'screen_share' | 'peer_video_state' | 'video_upgraded' | 'participants_changed' | 'outbound_audio_finished' | 'reaction' | 'hand_raise'
export interface StoneCallMediaPayload { call?: unknown; participantJid?: string | null; pcm?: Float32Array; [key: string]: unknown }
export interface StoneCallInfo {
  callId: string
  id: string
  status: string
  chatId: string | null
  peerJid: string | null
  from: string | null
  groupJid: string | null
  callerPn: string | null
  callCreator: string | null
  sourceJid: string | null
  stanzaId: string | null
  joinable: boolean
  reRing: boolean
  latencyMs: number | null
  isGroupCall: boolean
  isVoiceChat?: boolean
  isVideo: boolean
  date: Date
  stateData: { state: string; endReason?: string }
}
export interface StoneVoiceChat { groupJid: string; callId: string; callCreator: string }
export interface StoneCallCapabilities {
  sharedSocket: true
  incomingEvents: true
  rejectIncomingCall: true
  groupCallReject: boolean
  incomingMetadata: true
  callLinks: true
  groupCallInvites: boolean
  startCall: boolean
  acceptCall: boolean
  joinCall: boolean
  voiceChats: boolean
  liveAudio: boolean
  audioFiles: boolean
  videoMedia: boolean
}
export interface StoneCalls {
  on(event: StoneCallEvent, handler: (call: StoneCallInfo) => void): StoneCalls
  once(event: StoneCallEvent, handler: (call: StoneCallInfo) => void): StoneCalls
  off(event: StoneCallEvent, handler: (call: StoneCallInfo) => void): StoneCalls
  on(event: StoneCallMediaEvent, handler: (payload: StoneCallMediaPayload) => void): StoneCalls
  once(event: StoneCallMediaEvent, handler: (payload: StoneCallMediaPayload) => void): StoneCalls
  off(event: StoneCallMediaEvent, handler: (payload: StoneCallMediaPayload) => void): StoneCalls
  on(event: 'voice_chat', handler: (room: StoneVoiceChat) => void): StoneCalls
  off(event: 'voice_chat', handler: (room: StoneVoiceChat) => void): StoneCalls
  enableVoip(options?: { maxConcurrentCalls?: number; useRawUdpTransport?: boolean; logLevel?: string; participantAudio?: boolean }): Promise<StoneCallCapabilities>
  getVoipStatus(): { initialized: boolean; initializing: boolean; transport: string | null; transportFallback: boolean; lastCallState: { state: string; endReason: string | null } | null; error: { code: string; message: string } | null }
  getCapabilities(): StoneCallCapabilities
  getCall(callId: string): StoneCallInfo | null
  getCalls(): StoneCallInfo[]
  rejectCall(callId: string): Promise<void>
  createCallLink(type?: 'audio' | 'video', event?: { startTime: number }, timeoutMs?: number): Promise<string | undefined>
  sendGroupCallInvite(groupJid: string, options?: { type?: 'audio' | 'video'; text?: string }): Promise<{
    groupJid: string
    type: 'audio' | 'video'
    url: string
    message: import('../Types/index.js').WAMessage
  }>
  /** Disponíveis SOMENTE depois de enableVoip() concluir com o motor de mídia carregado. */
  startCall(options: { peerJid?: string; groupJid?: string; participants?: Array<{ jid: string; devices?: string[] }>; isVideo?: boolean; audioFile?: string }): Promise<string>
  startGroupCall(options: { groupJid: string; participants: Array<{ jid: string; devices?: string[] }>; isVideo?: boolean; audioFile?: string }): Promise<string>
  /** Abre a sala de voz do grupo sem tocar para ninguém. Experimental. */
  startVoiceChat(groupJid: string): Promise<string>
  /** Entra na sala de voz que alguém abriu no grupo. Experimental. */
  joinVoiceChat(groupJid: string): Promise<string>
  getVoiceChat(groupJid: string): (StoneVoiceChat & { joined: boolean }) | null
  acceptCall(callId: string): Promise<void>
  joinCall(callId: string): Promise<void>
  leaveCall(callId: string): Promise<void>
  endCall(callId: string): Promise<void>
  loadAudio(callId: string, file: string): Promise<void>
  playAudio(...args: any[]): never
  setExternalAudioMode(callId: string, enabled: boolean): void
  feedLiveAudio(callId: string, samples: Float32Array): number
  getLiveBufferMs(callId: string): number
  getFeedWatermarksMs(callId: string): unknown
  setMute(callId: string, muted: boolean): void
  requestParticipantMute(callId: string, participantJid: string): Promise<void>
  setHandRaised(callId: string, raised: boolean): Promise<void>
  setScreenShare(callId: string, sharing: boolean): Promise<void>
  sendReaction(callId: string, reaction: string): boolean
  setVideoEnabled(callId: string, enabled: boolean): Promise<void>
  setVideoSubscriptions(callId: string, subscriptions: ReadonlyArray<{ participantJid: string; quality?: number }> | null): void
  requestVideoUpgrade(callId: string): Promise<string>
  acceptVideoUpgrade(callId: string): Promise<void>
  rejectVideoUpgrade(callId: string): Promise<void>
  cancelVideoUpgrade(callId: string): Promise<void>
  feedLiveVideo(callId: string, data: Uint8Array, timestampUs: number): number
  destroy(): void
}
export declare function createStoneCalls(socket: {
  ev: { on(event: string, handler: (event: any) => void): any; off(event: string, handler: (event: any) => void): any }
  rejectCall(callId: string, from: string): Promise<void>
  sendNode?: (node: any) => Promise<void>
  createCallLink(type: 'audio' | 'video', event?: { startTime: number }, timeoutMs?: number): Promise<string | undefined>
  sendGroupCallInvite?: (jid: string, options?: { type?: 'audio' | 'video'; text?: string }) => Promise<any>
}): StoneCalls
