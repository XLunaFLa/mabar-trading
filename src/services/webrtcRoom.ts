import { PeerPlayer } from "../types/trading";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export type PeerSyncPayload = Omit<PeerPlayer, "id" | "isLocal" | "isSpeaking">;

interface RoomCallbacks {
  onPeerConnected: (peerId: string, nickname: string) => void;
  onPeerDisconnected: (peerId: string) => void;
  onPeerState: (peerId: string, payload: PeerSyncPayload) => void;
  onRemoteStream: (peerId: string, stream: MediaStream | null) => void;
  onLocalStream: (stream: MediaStream | null) => void;
  onStatusChange: (status: "disconnected" | "connecting" | "connected", error?: string) => void;
}

export class WebRTCRoomClient {
  private selfId: string;
  private ws: WebSocket | null = null;
  private pcs = new Map<string, RTCPeerConnection>();
  private dataChannels = new Map<string, RTCDataChannel>();
  private remoteStreams = new Map<string, MediaStream>();
  private localStream: MediaStream | null = null;
  private callbacks: RoomCallbacks;
  private latestStateProvider: () => PeerSyncPayload;

  constructor(callbacks: RoomCallbacks, latestStateProvider: () => PeerSyncPayload) {
    this.selfId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `peer-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.callbacks = callbacks;
    this.latestStateProvider = latestStateProvider;
  }

  public connect(signalingBaseUrl: string, roomCode: string, nickname: string) {
    this.disconnect();
    this.callbacks.onStatusChange("connecting");

    const cleanBase = signalingBaseUrl.trim().replace(/\/+$/, "");
    const wsUrl = `${cleanBase}/room/${encodeURIComponent(
      roomCode.trim().toUpperCase()
    )}?peerId=${encodeURIComponent(this.selfId)}&nickname=${encodeURIComponent(nickname)}`;

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        this.callbacks.onStatusChange("connected");
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.type === "room-peers" && Array.isArray(msg.peers)) {
            for (const p of msg.peers) {
              this.callbacks.onPeerConnected(p.peerId, p.nickname);
              await this.ensurePeerConnection(p.peerId, this.selfId < p.peerId);
            }
          } else if (msg.type === "peer-joined") {
            this.callbacks.onPeerConnected(msg.peerId, msg.nickname);
            await this.ensurePeerConnection(msg.peerId, this.selfId < msg.peerId);
          } else if (msg.type === "peer-left") {
            this.removePeer(msg.peerId);
          } else if (msg.type === "signal" && msg.fromId && msg.signal) {
            await this.handleSignal(msg.fromId, msg.signal);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        this.callbacks.onStatusChange(
          "disconnected",
          "Gagal terhubung ke Signaling Server Cloudflare"
        );
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.callbacks.onStatusChange("disconnected");
        }
      };
    } catch {
      this.callbacks.onStatusChange("disconnected", "URL Signaling tidak valid");
    }
  }

  public disconnect() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    for (const peerId of Array.from(this.pcs.keys())) {
      this.removePeer(peerId);
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
      this.callbacks.onLocalStream(null);
    }

    this.callbacks.onStatusChange("disconnected");
  }

  public async setMedia(micOn: boolean, cameraOn: boolean): Promise<string | null> {
    if (!micOn && !cameraOn) {
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
        this.callbacks.onLocalStream(null);
      }
      await this.syncTracksToPeers();
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: micOn
          ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          : false,
        video: cameraOn ? { width: 320, height: 180, frameRate: 20 } : false,
      });

      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
      }
      this.localStream = stream;
      this.callbacks.onLocalStream(stream);
      await this.syncTracksToPeers();
      return null;
    } catch (err: any) {
      return err?.message || "Izin mikrofon/kamera ditolak atau perangkat tidak ditemukan";
    }
  }

  public setAudioMuted(muted: boolean) {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  public broadcastState(payload: PeerSyncPayload) {
    const raw = JSON.stringify({ type: "state", payload });
    for (const dc of this.dataChannels.values()) {
      if (dc.readyState === "open") {
        try {
          dc.send(raw);
        } catch {
          // ignore send error
        }
      }
    }
  }

  private async syncTracksToPeers() {
    const audioTrack = this.localStream?.getAudioTracks()[0] ?? null;
    const videoTrack = this.localStream?.getVideoTracks()[0] ?? null;

    for (const [peerId, pc] of this.pcs.entries()) {
      const transceivers = pc.getTransceivers();
      let audioReplaced = false;
      let videoReplaced = false;

      for (const tr of transceivers) {
        const kind = tr.receiver?.track?.kind || tr.sender?.track?.kind;
        if (kind === "audio" && !audioReplaced) {
          tr.direction = "sendrecv";
          await tr.sender.replaceTrack(audioTrack).catch(() => {});
          audioReplaced = true;
        } else if (kind === "video" && !videoReplaced) {
          tr.direction = "sendrecv";
          await tr.sender.replaceTrack(videoTrack).catch(() => {});
          videoReplaced = true;
        }
      }

      if ((!audioReplaced && audioTrack) || (!videoReplaced && videoTrack)) {
        if (!audioReplaced && audioTrack && this.localStream) {
          pc.addTrack(audioTrack, this.localStream);
        }
        if (!videoReplaced && videoTrack && this.localStream) {
          pc.addTrack(videoTrack, this.localStream);
        }
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          this.sendSignal(peerId, { sdp: pc.localDescription });
        } catch {
          // ignore if peer not ready
        }
      }
    }
  }

  private sendSignal(targetId: string, signal: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "signal", targetId, signal }));
    }
  }

  private async ensurePeerConnection(peerId: string, isInitiator: boolean) {
    if (this.pcs.has(peerId)) return this.pcs.get(peerId)!;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pcs.set(peerId, pc);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendSignal(peerId, { candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      const existing = this.remoteStreams.get(peerId) || new MediaStream();
      if (!existing.getTracks().some((t) => t.id === e.track.id)) {
        existing.addTrack(e.track);
      }
      this.remoteStreams.set(peerId, existing);
      this.callbacks.onRemoteStream(peerId, existing);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.removePeer(peerId);
      }
    };

    if (isInitiator) {
      // Pre-allocate sendrecv transceivers so toggling Mic/Camera never causes SDP glare
      const audioTrack = this.localStream?.getAudioTracks()[0] ?? null;
      const videoTrack = this.localStream?.getVideoTracks()[0] ?? null;
      const audioTr = pc.addTransceiver("audio", { direction: "sendrecv" });
      const videoTr = pc.addTransceiver("video", { direction: "sendrecv" });
      if (audioTrack) await audioTr.sender.replaceTrack(audioTrack).catch(() => {});
      if (videoTrack) await videoTr.sender.replaceTrack(videoTrack).catch(() => {});

      const dc = pc.createDataChannel("mabar-sync", { ordered: true });
      this.attachDataChannel(peerId, dc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal(peerId, { sdp: pc.localDescription });
    } else {
      pc.ondatachannel = (e) => {
        this.attachDataChannel(peerId, e.channel);
      };
    }

    return pc;
  }

  private attachDataChannel(peerId: string, dc: RTCDataChannel) {
    this.dataChannels.set(peerId, dc);
    dc.onopen = () => {
      try {
        dc.send(JSON.stringify({ type: "state", payload: this.latestStateProvider() }));
      } catch {
        // ignore
      }
    };
    dc.onmessage = (e) => {
      try {
        const msg = JSON.parse(String(e.data));
        if (msg.type === "state" && msg.payload) {
          this.callbacks.onPeerState(peerId, msg.payload);
        }
      } catch {
        // ignore
      }
    };
  }

  private async handleSignal(fromId: string, signal: any) {
    const pc = await this.ensurePeerConnection(fromId, false);

    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      if (signal.sdp.type === "offer") {
        const audioTrack = this.localStream?.getAudioTracks()[0] ?? null;
        const videoTrack = this.localStream?.getVideoTracks()[0] ?? null;
        for (const tr of pc.getTransceivers()) {
          tr.direction = "sendrecv";
          const kind = tr.receiver?.track?.kind;
          if (kind === "audio" && audioTrack) {
            await tr.sender.replaceTrack(audioTrack).catch(() => {});
          } else if (kind === "video" && videoTrack) {
            await tr.sender.replaceTrack(videoTrack).catch(() => {});
          }
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal(fromId, { sdp: pc.localDescription });
      }
    } else if (signal.candidate) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }

  private removePeer(peerId: string) {
    const dc = this.dataChannels.get(peerId);
    if (dc) {
      try {
        dc.close();
      } catch {
        // ignore
      }
      this.dataChannels.delete(peerId);
    }

    const pc = this.pcs.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      this.pcs.delete(peerId);
    }

    if (this.remoteStreams.has(peerId)) {
      this.remoteStreams.delete(peerId);
      this.callbacks.onRemoteStream(peerId, null);
    }

    this.callbacks.onPeerDisconnected(peerId);
  }
}
