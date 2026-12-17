import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  PhoneArrowDownLeftIcon,
  PhoneXMarkIcon,
  VideoCameraIcon,
} from "@heroicons/react/24/outline";
import api, { getApiError, getStoredUser } from "../services/api";
import UserAvatar from "../components/UserAvatar";
import { startBackgroundTicker } from "../utils/backgroundTicker";

const CallContext = createContext(null);

// Shown in the call window while the connection is being re-established.
const RECONNECTING_MESSAGE = "Reconnecting… the connection dropped for a moment.";
// Wait this long after a drop before renegotiating (short blips recover by themselves),
// retry this often, and give up after this long without a connection.
const RECONNECT_DELAY_MS = 3000;
const RECONNECT_RETRY_MS = 8000;
const RECONNECT_GIVE_UP_MS = 30000;

const FALLBACK_ICE_SERVERS = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

// TURN credentials come from the backend (GET /calls/ice-servers) so they can be rotated
// without a frontend release. Cached until shortly before they expire.
let iceServerCache = { servers: null, expiresAt: 0 };
// Last settings that loaded, kept until their credentials really expire.
let lastGoodIceServers = { servers: null, validUntil: 0 };
let iceServerRequest = null;

async function fetchIceServers() {
  // Without the relay, calls between phones on different mobile or office networks often
  // fail to connect, so try twice (slow networks) before going ahead with STUN only.
  for (const timeout of [6000, 10000]) {
    try {
      const res = await api.get("/calls/ice-servers", { timeout, params: { _ts: Date.now() } });
      const servers = Array.isArray(res.data?.iceServers) && res.data.iceServers.length
        ? res.data.iceServers
        : FALLBACK_ICE_SERVERS;
      const ttlMs = Math.max(60, (res.data?.ttlSeconds || 3600) - 600) * 1000;
      iceServerCache = { servers, expiresAt: Date.now() + ttlMs };
      if (res.data?.turnConfigured) {
        lastGoodIceServers = { servers, validUntil: Date.now() + (res.data?.ttlSeconds || 3600) * 1000 - 60000 };
      }
      if (!res.data?.turnConfigured) {
        console.warn("Calls: no TURN relay configured; calls across strict NAT/firewalls may fail.");
      }
      return servers;
    } catch (err) {
      if (err?.response?.status === 401) break;
    }
  }
  if (lastGoodIceServers.servers && Date.now() < lastGoodIceServers.validUntil) {
    return lastGoodIceServers.servers;
  }
  console.warn("Calls: could not load the call relay settings; this call may not connect on some networks.");
  return FALLBACK_ICE_SERVERS;
}

export async function getIceServers() {
  if (iceServerCache.servers && Date.now() < iceServerCache.expiresAt) {
    return iceServerCache.servers;
  }
  // Share one request between callers (for example a call starting while the warm-up runs).
  if (!iceServerRequest) {
    iceServerRequest = fetchIceServers().finally(() => {
      iceServerRequest = null;
    });
  }
  return iceServerRequest;
}

// Load relay settings ahead of time so a call never waits on them or starts without them.
export function warmIceServers() {
  if (localStorage.getItem("token")) getIceServers().catch(() => {});
}

export const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

function prepareSdpForSignaling(sdp) {
  if (!sdp || typeof sdp !== "string") return sdp;

  const lines = sdp
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !line.startsWith("a=ssrc:") && !line.startsWith("a=ssrc-group:"));

  return `${lines.join("\r\n")}\r\n`;
}

function peerLabel(call, currentUserId) {
  if (!call) return "User";
  if (call.caller_id === currentUserId) return call.callee_username || "User";
  return call.caller_username || "User";
}

function MediaTile({ stream, label, className = "" }) {
  const [, forceRender] = useState(0);
  const videoRef = useCallback(
    (video) => {
      if (!video) return;
      if (video.srcObject !== stream) video.srcObject = stream || null;
      video.play?.().catch(() => {});
    },
    [stream]
  );

  // Re-render when a remote video track starts or stops sending frames.
  useEffect(() => {
    if (!stream) return undefined;
    const bump = () => forceRender((n) => n + 1);
    const tracks = stream.getVideoTracks();
    tracks.forEach((track) => {
      track.addEventListener("unmute", bump);
      track.addEventListener("mute", bump);
      track.addEventListener("ended", bump);
    });
    stream.addEventListener?.("addtrack", bump);
    return () => {
      tracks.forEach((track) => {
        track.removeEventListener("unmute", bump);
        track.removeEventListener("mute", bump);
        track.removeEventListener("ended", bump);
      });
      stream.removeEventListener?.("addtrack", bump);
    };
  }, [stream]);

  if (!stream) {
    return (
      <div className={`flex items-center justify-center bg-slate-900 text-white ${className}`}>
        <p className="text-sm font-medium text-slate-300">{label}</p>
      </div>
    );
  }

  const hasVideo = stream.getVideoTracks().some((track) => track.enabled && track.readyState === "live");

  if (!hasVideo) {
    return (
      <div className={`flex items-center justify-center bg-slate-900 text-white ${className}`}>
        <p className="text-sm font-medium">{label}</p>
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      className={`bg-slate-900 object-cover ${className}`}
    />
  );
}

function formatCallError(err, fallback) {
  if (err?.response) {
    return getApiError(err, fallback);
  }

  const name = err?.name || "";
  const message = typeof err?.message === "string" ? err.message.trim() : "";

  if (name === "NotAllowedError" || /permission/i.test(message)) {
    return "Microphone access was blocked. Allow camera/microphone in your browser settings and try again.";
  }
  if (name === "NotFoundError") {
    return "No microphone or camera was found on this device.";
  }
  if (name === "NotReadableError" || /in use|busy|starting/i.test(message)) {
    return "Your microphone is already in use, often by another browser tab. Close other call tabs and try again.";
  }
  if (message) {
    return message;
  }

  return fallback;
}

function callStatusText(callPhase, callType, label) {
  const kind = callType === "video" ? "Video" : "Voice";
  switch (callPhase) {
    case "incoming":
      return `Incoming ${kind.toLowerCase()} call from ${label}`;
    case "outgoing":
      return `Calling ${label}...`;
    case "connecting":
      return `Connecting to ${label}...`;
    case "preparing":
      return `Starting ${kind.toLowerCase()} call...`;
    case "active":
      return `${kind} call with ${label}`;
    case "ended":
      return `Call with ${label} ended`;
    default:
      return "";
  }
}

function CallStatusBanner({
  callSession,
  callPhase,
  callType,
  onAccept,
  onReject,
  onEnd,
  busy,
}) {
  const currentUser = getStoredUser();
  if (callPhase === "idle" || callPhase === "ended") return null;

  const label = peerLabel(callSession, currentUser?.id);
  const statusText = callStatusText(callPhase, callType, label);
  const isIncoming = callPhase === "incoming";
  const isOutgoing = callPhase === "outgoing" || callPhase === "connecting" || callPhase === "preparing";

  return (
    <div
      className={`call-banner fixed left-0 right-0 top-0 z-[95] border-b px-4 py-3 shadow-lg ${
        isIncoming
          ? "animate-pulse border-emerald-400 bg-emerald-600 text-white"
          : isOutgoing
            ? "border-sky-400 bg-sky-600 text-white"
            : "border-primary bg-primary text-white"
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-3 w-3 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{statusText}</p>
            <p className="truncate text-xs opacity-90">
              {isIncoming ? "Tap Accept to answer" : isOutgoing ? "Waiting for answer..." : "Call in progress"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isIncoming ? (
            <>
              <button type="button" onClick={onReject} disabled={busy} className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-bold hover:bg-white/25 disabled:opacity-50">
                Decline
              </button>
              <button type="button" onClick={onAccept} disabled={busy} className="rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
                Accept
              </button>
            </>
          ) : (
            <button type="button" onClick={onEnd} className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-bold hover:bg-white/25">
              {isOutgoing ? "Cancel" : "End call"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function useIncomingCallAlerts(callPhase, callSession) {
  const ringtoneRef = useRef({ interval: null, ctx: null });

  useEffect(() => {
    if (callPhase !== "incoming" || !callSession) return undefined;

    const currentUser = getStoredUser();
    const label = peerLabel(callSession, currentUser?.id);
    const originalTitle = document.title;
    let showAlert = true;

    const titleTimer = window.setInterval(() => {
      document.title = showAlert ? `Incoming call - ${label}` : originalTitle;
      showAlert = !showAlert;
    }, 1000);

    if (typeof Notification !== "undefined") {
      if (Notification.permission === "granted") {
        new Notification(`Incoming call from ${label}`, {
          body: callSession.call_type === "video" ? "Video call" : "Voice call",
          tag: `call-${callSession.id}`,
          requireInteraction: true,
        });
      } else if (Notification.permission !== "denied") {
        Notification.requestPermission().then((permission) => {
          if (permission === "granted") {
            new Notification(`Incoming call from ${label}`, {
              body: callSession.call_type === "video" ? "Video call" : "Voice call",
              tag: `call-${callSession.id}`,
              requireInteraction: true,
            });
          }
        });
      }
    }

    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        const ctx = new AudioContext();
        ringtoneRef.current.ctx = ctx;

        const playTone = (frequency, durationMs) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = frequency;
          gain.gain.value = 0.12;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          window.setTimeout(() => {
            osc.stop();
            osc.disconnect();
            gain.disconnect();
          }, durationMs);
        };

        const playRing = () => {
          playTone(880, 180);
          window.setTimeout(() => playTone(660, 180), 220);
        };

        playRing();
        ringtoneRef.current.interval = window.setInterval(playRing, 2200);
      }
    } catch {
      // Ignore browsers that block audio.
    }

    return () => {
      window.clearInterval(titleTimer);
      document.title = originalTitle;
      if (ringtoneRef.current.interval) {
        window.clearInterval(ringtoneRef.current.interval);
        ringtoneRef.current.interval = null;
      }
      ringtoneRef.current.ctx?.close?.();
      ringtoneRef.current.ctx = null;
    };
  }, [callPhase, callSession]);
}

function CallErrorBanner({ message, onDismiss }) {
  if (!message || message === RECONNECTING_MESSAGE) return null;
  return (
    <div className="call-toast fixed bottom-4 left-1/2 z-[110] w-[min(92vw,28rem)] -translate-x-1/2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-rose-900">
            {/^(No answer|Call declined)/.test(message) ? "Call not answered" : "Call failed"}
          </p>
          <p className="mt-1 text-sm text-rose-800">{message}</p>
        </div>
        <button type="button" onClick={onDismiss} className="rounded-md px-2 py-1 text-sm font-bold text-rose-700 hover:bg-rose-100">
          Close
        </button>
      </div>
    </div>
  );
}

function CallOverlay({
  callSession,
  callPhase,
  callError,
  callType,
  localStream,
  remoteStream,
  onAccept,
  onReject,
  onEnd,
  busy,
}) {
  const currentUser = getStoredUser();
  const label = peerLabel(callSession, currentUser?.id);
  const peerUser =
    callSession?.caller_id === currentUser?.id
      ? { username: callSession?.callee_username }
      : { username: callSession?.caller_username };
  const [audioBlocked, setAudioBlocked] = useState(false);
  const audioElRef = useRef(null);

  const playRemoteAudio = useCallback(() => {
    const audio = audioElRef.current;
    if (!audio || !audio.srcObject) return;
    audio
      .play()
      .then(() => setAudioBlocked(false))
      .catch((err) => {
        // Autoplay policy: the browser needs a user gesture before it plays sound.
        if (err?.name === "NotAllowedError") setAudioBlocked(true);
      });
  }, []);

  // Callback ref: attaches the remote stream whenever the <audio> element mounts,
  // so audio is never lost if the stream arrives before the element exists.
  const remoteAudioRef = useCallback(
    (audio) => {
      audioElRef.current = audio;
      if (!audio) return;
      if (audio.srcObject !== remoteStream) audio.srcObject = remoteStream || null;
      if (remoteStream) playRemoteAudio();
    },
    [remoteStream, playRemoteAudio]
  );

  useEffect(() => {
    if (!remoteStream) setAudioBlocked(false);
  }, [remoteStream]);

  if (callPhase === "idle") return null;

  const isVideo = callType === "video";
  const showActiveMedia = callPhase === "active" || callPhase === "connecting";
  const isIncoming = callPhase === "incoming";
  const isPreparing = callPhase === "preparing";
  const statusText = callStatusText(callPhase, callType, label || "User");

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-md">
      {/* Always mounted while a call UI is shown, for audio and video calls alike. */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      <div
        className={`w-full max-w-lg overflow-hidden rounded-3xl border shadow-2xl ${
          isIncoming ? "border-emerald-400 bg-gradient-to-b from-emerald-950 to-slate-950" : "border-slate-700 bg-slate-950"
        }`}
      >
        {showActiveMedia && isVideo ? (
          <div className="call-video relative aspect-video w-full bg-black">
            <MediaTile stream={remoteStream} label={`${label} camera off`} className="h-full w-full" />
            <MediaTile
              stream={localStream}
              label="You"
              className="call-self absolute bottom-4 right-4 h-28 w-40 rounded-lg border border-white/20 shadow-lg"
            />
          </div>
        ) : (
          <div className="call-info flex flex-col items-center px-8 pb-8 pt-12 text-center text-white">
            <div className="relative mb-6">
              {isIncoming ? (
                <>
                  <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/30" />
                  <span className="absolute -inset-3 animate-pulse rounded-full border-2 border-emerald-400/50" />
                  <span className="absolute -inset-6 animate-pulse rounded-full border border-emerald-400/30 [animation-delay:300ms]" />
                </>
              ) : null}
              <UserAvatar user={peerUser} className="relative h-24 w-24 text-2xl ring-4 ring-white/20" iconClassName="h-12 w-12" />
            </div>
            <p className={`mb-2 text-xs font-bold uppercase tracking-[0.2em] ${isIncoming ? "text-emerald-300" : "text-slate-400"}`}>
              {isIncoming
                ? "Incoming call"
                : isPreparing
                  ? "Starting call"
                  : callPhase === "outgoing"
                    ? "Outgoing call"
                    : callPhase === "ended"
                      ? "Call ended"
                      : "Live call"}
            </p>
            <h2 className="text-3xl font-bold">{label || "Contact"}</h2>
            <p className="mt-3 text-base text-slate-200">{statusText}</p>
            {callPhase === "preparing" ? (
              <p className="mt-2 text-sm text-slate-400">Allow microphone access to continue...</p>
            ) : null}
          </div>
        )}

        {audioBlocked && showActiveMedia ? (
          <button
            type="button"
            onClick={playRemoteAudio}
            className="w-full border-t border-amber-500/30 bg-amber-900/40 px-6 py-3 text-sm font-semibold text-amber-100 hover:bg-amber-900/60"
          >
            Your browser paused the call audio. Tap here to hear {label || "the other person"}.
          </button>
        ) : null}

        {callError ? (
          <div className="border-t border-rose-500/30 bg-rose-950/40 px-6 py-3 text-sm font-medium text-rose-200">
            {callError}
          </div>
        ) : null}

        <div className="call-actions flex flex-wrap items-center justify-center gap-3 border-t border-slate-800 px-6 py-5">
          {callPhase === "incoming" ? (
            <>
              <button
                type="button"
                onClick={onReject}
                disabled={busy}
                className="btn btn-danger inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PhoneXMarkIcon className="h-5 w-5" />
                Decline
              </button>
              <button
                type="button"
                onClick={onAccept}
                disabled={busy}
                className="btn btn-primary inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isVideo ? <VideoCameraIcon className="h-5 w-5" /> : <PhoneArrowDownLeftIcon className="h-5 w-5" />}
                Accept
              </button>
            </>
          ) : null}

          {callPhase === "outgoing" || callPhase === "connecting" || callPhase === "active" || isPreparing ? (
            <button
              type="button"
              onClick={onEnd}
              disabled={busy && callPhase === "outgoing"}
              className="btn btn-danger inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PhoneXMarkIcon className="h-5 w-5" />
              {callPhase === "outgoing" ? "Cancel" : "End call"}
            </button>
          ) : null}

          {callPhase === "ended" ? (
            <button type="button" onClick={onEnd} className="btn btn-secondary">
              Close
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function CallProvider({ children }) {
  const pcRef = useRef(null);
  const callIdRef = useRef("");
  const candidateSinceRef = useRef(0);
  const seenCandidateIdsRef = useRef(new Set());
  const pollTimerRef = useRef(null);
  const incomingTimerRef = useRef(null);
  const remoteDescriptionSetRef = useRef(false);
  const roleRef = useRef(""); // "caller" | "callee"
  const signalSinceRef = useRef(0);
  const seenSignalIdsRef = useRef(new Set());
  const reconnectRef = useRef({ timer: null, startedAt: 0 });
  const restartIceRef = useRef(async () => {});
  const pendingRemoteCandidatesRef = useRef([]);
  const pendingLocalCandidatesRef = useRef([]);
  const localStreamRef = useRef(null);

  const [callSession, setCallSession] = useState(null);
  const [callPhase, setCallPhase] = useState("idle");
  const [callType, setCallType] = useState("audio");
  const [callError, setCallError] = useState("");
  const [busy, setBusy] = useState(false);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      pollTimerRef.current();
      pollTimerRef.current = null;
    }
  }, []);

  const stopLocalMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
  }, []);

  const resetPeerState = useCallback(() => {
    stopPolling();
    pcRef.current?.close();
    pcRef.current = null;
    callIdRef.current = "";
    candidateSinceRef.current = 0;
    seenCandidateIdsRef.current = new Set();
    roleRef.current = "";
    signalSinceRef.current = 0;
    seenSignalIdsRef.current = new Set();
    window.clearTimeout(reconnectRef.current.timer);
    reconnectRef.current = { timer: null, startedAt: 0 };
    remoteDescriptionSetRef.current = false;
    pendingRemoteCandidatesRef.current = [];
    pendingLocalCandidatesRef.current = [];
  }, [stopPolling]);

  const cleanupMedia = useCallback(() => {
    resetPeerState();
    stopLocalMedia();
  }, [resetPeerState, stopLocalMedia]);

  const resetCall = useCallback(() => {
    cleanupMedia();
    setCallSession(null);
    setCallPhase("idle");
    setCallType("audio");
    setCallError("");
    setBusy(false);
  }, [cleanupMedia]);

  const getMedia = useCallback(async (type) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not support camera or microphone access.");
    }
    if (type !== "video") {
      return navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false });
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: { facingMode: "user" } });
    } catch (err) {
      // No camera, or another app (Teams, Zoom) holds it: carry on with voice only.
      if (["NotFoundError", "NotReadableError", "OverconstrainedError", "AbortError"].includes(err?.name)) {
        return navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false });
      }
      throw err;
    }
  }, []);

  const postIceCandidate = useCallback(async (callId, candidate) => {
    if (!callId || !candidate?.candidate) return;
    await api.post(`/chats/calls/${callId}/candidates`, {
      candidate: {
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid ?? "",
        sdpMLineIndex: candidate.sdpMLineIndex ?? 0,
      },
    });
  }, []);

  const flushLocalCandidates = useCallback(async () => {
    const callId = callIdRef.current;
    if (!callId) return;

    const pending = pendingLocalCandidatesRef.current.splice(0);
    for (const candidate of pending) {
      try {
        await postIceCandidate(callId, candidate);
      } catch {
        // Ignore transient candidate upload failures.
      }
    }
  }, [postIceCandidate]);

  const postCallSignal = useCallback((callId, kind, payload) => {
    return api.post(`/chats/calls/${callId}/signals`, { kind, payload: JSON.stringify(payload) }, { timeout: 8000 });
  }, []);

  const clearReconnect = useCallback(() => {
    window.clearTimeout(reconnectRef.current.timer);
    reconnectRef.current = { timer: null, startedAt: 0 };
  }, []);

  // ICE restart: the caller makes a fresh offer with new connection details (and fresh
  // relay credentials, including the port-443 relay); the callee asks the caller to do so.
  const restartIce = useCallback(async () => {
    const pc = pcRef.current;
    const callId = callIdRef.current;
    if (!pc || !callId || pc.signalingState === "closed") return;
    const state = reconnectRef.current;
    window.clearTimeout(state.timer);
    if (!state.startedAt) state.startedAt = Date.now();

    if (Date.now() - state.startedAt > RECONNECT_GIVE_UP_MS) {
      clearReconnect();
      setCallError("The call dropped because the connection was lost. Try calling again.");
      setCallPhase("ended");
      stopPolling();
      api.post(`/chats/calls/${callId}/end`, null, { timeout: 8000 }).catch(() => {});
      return;
    }
    setCallError(RECONNECTING_MESSAGE);

    try {
      if (roleRef.current === "caller") {
        try {
          const iceServers = await getIceServers();
          pc.setConfiguration({ ...pc.getConfiguration(), iceServers });
        } catch {
          // keep the current relay settings
        }
        if (pc.signalingState === "have-local-offer") {
          await pc.setLocalDescription({ type: "rollback" }); // the last offer went unanswered
        }
        if (pc.signalingState === "stable") {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          await postCallSignal(callId, "offer", { type: offer.type, sdp: pc.localDescription?.sdp || offer.sdp });
        }
      } else {
        await postCallSignal(callId, "restart", { state: pc.iceConnectionState });
      }
    } catch {
      // try again on the next round
    }

    state.timer = window.setTimeout(() => {
      const current = pcRef.current;
      if (current && !["connected", "completed"].includes(current.iceConnectionState)) {
        restartIceRef.current();
      }
    }, RECONNECT_RETRY_MS);
  }, [clearReconnect, postCallSignal, stopPolling]);
  restartIceRef.current = restartIce;

  const attachPeerHandlers = useCallback(
    (pc) => {
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const callId = callIdRef.current;
        if (!callId) {
          pendingLocalCandidatesRef.current.push(event.candidate);
          return;
        }
        postIceCandidate(callId, event.candidate).catch(() => {});
      };

      pc.ontrack = (event) => {
        const remote = event.streams?.[0] || new MediaStream([event.track]);
        setRemoteStream(remote);
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === "connected" || state === "completed") {
          clearReconnect();
          setCallPhase("active");
          setCallError("");
        } else if (state === "disconnected") {
          // Often recovers by itself within a second or two; renegotiate if it does not.
          setCallError(RECONNECTING_MESSAGE);
          if (!reconnectRef.current.timer) {
            reconnectRef.current.timer = window.setTimeout(() => {
              const current = pcRef.current;
              if (current && !["connected", "completed"].includes(current.iceConnectionState)) {
                restartIceRef.current();
              }
            }, RECONNECT_DELAY_MS);
          }
        } else if (state === "failed" && remoteDescriptionSetRef.current) {
          restartIceRef.current();
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          clearReconnect();
          setCallPhase("active");
          setCallError("");
        }
      };
    },
    [clearReconnect, postIceCandidate]
  );

  const flushPendingRemoteCandidates = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !remoteDescriptionSetRef.current) return;

    const pending = pendingRemoteCandidatesRef.current.splice(0);
    for (const candidate of pending) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // Ignore candidates that arrive out of order.
      }
    }
  }, []);

  const setRemoteDescription = useCallback(
    async (description) => {
      const pc = pcRef.current;
      if (!pc) {
        throw new Error("Call connection was not ready. Try again.");
      }
      await pc.setRemoteDescription(description);
      remoteDescriptionSetRef.current = true;
      await flushPendingRemoteCandidates();
    },
    [flushPendingRemoteCandidates]
  );

  const ingestCandidates = useCallback(async () => {
    const pc = pcRef.current;
    if (!callIdRef.current || !pc) return;

    const res = await api.get(`/chats/calls/${callIdRef.current}/candidates`, {
      params: { since_id: candidateSinceRef.current, _ts: Date.now() },
      headers: { "Cache-Control": "no-cache" },
      timeout: 8000,
    });
    if (pcRef.current !== pc) return;

    for (const item of res.data.candidates || []) {
      if (seenCandidateIdsRef.current.has(item.id)) continue;
      seenCandidateIdsRef.current.add(item.id);
      candidateSinceRef.current = Math.max(candidateSinceRef.current, item.id);
      if (!item.candidate) continue;

      const ice = new RTCIceCandidate({
        candidate: item.candidate,
        sdpMid: item.sdp_mid || undefined,
        sdpMLineIndex: item.sdp_m_line_index ?? undefined,
      });

      if (remoteDescriptionSetRef.current) {
        try {
          await pc.addIceCandidate(ice);
        } catch {
          // A candidate the connection rejects will not work later either.
        }
      } else {
        pendingRemoteCandidatesRef.current.push(ice);
      }
    }
  }, []);

  const ingestSignals = useCallback(async () => {
    const pc = pcRef.current;
    const callId = callIdRef.current;
    if (!pc || !callId) return;
    const res = await api.get(`/chats/calls/${callId}/signals`, {
      params: { since_id: signalSinceRef.current, _ts: Date.now() },
      headers: { "Cache-Control": "no-cache" },
      timeout: 8000,
    });
    if (pcRef.current !== pc) return;
    for (const item of res.data.signals || []) {
      if (seenSignalIdsRef.current.has(item.id)) continue;
      seenSignalIdsRef.current.add(item.id);
      signalSinceRef.current = Math.max(signalSinceRef.current, item.id);
      let payload;
      try {
        payload = JSON.parse(item.payload);
      } catch {
        continue;
      }
      try {
        if (item.kind === "offer" && roleRef.current === "callee") {
          if (pc.signalingState !== "stable") continue;
          await pc.setRemoteDescription({ type: "offer", sdp: prepareSdpForSignaling(payload.sdp) });
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await postCallSignal(callId, "answer", { type: answer.type, sdp: pc.localDescription?.sdp || answer.sdp });
        } else if (item.kind === "answer" && roleRef.current === "caller") {
          if (pc.signalingState !== "have-local-offer") continue;
          await pc.setRemoteDescription({ type: "answer", sdp: prepareSdpForSignaling(payload.sdp) });
        } else if (item.kind === "restart" && roleRef.current === "caller") {
          // The other side lost the connection (it can break one way only): renegotiate.
          restartIceRef.current();
        }
      } catch {
        // a stale message; the reconnect timer tries again
      }
    }
  }, [postCallSignal]);

  const startPolling = useCallback(
    (callId, role) => {
      stopPolling();

      const poll = async () => {
        try {
          await ingestCandidates();
          if (remoteDescriptionSetRef.current) await ingestSignals();
          const livePc = pcRef.current;
          if (
            reconnectRef.current.startedAt &&
            livePc &&
            ["connected", "completed"].includes(livePc.iceConnectionState) &&
            livePc.signalingState === "stable"
          ) {
            // Reconnected without a state change event (the old path came back): clear the notice.
            clearReconnect();
            setCallError((current) => (current === RECONNECTING_MESSAGE ? "" : current));
          }
          const res = await api.get(`/chats/calls/${callId}`, {
            params: { _ts: Date.now() },
            headers: { "Cache-Control": "no-cache" },
            timeout: 8000,
          });
          if (callIdRef.current !== callId) return;
          const call = res.data.call;
          setCallSession(call);

          if (
            role === "caller" &&
            call.status === "accepted" &&
            call.answer_sdp &&
            pcRef.current &&
            !remoteDescriptionSetRef.current
          ) {
            setCallPhase("connecting");
            await setRemoteDescription({
              type: "answer",
              sdp: prepareSdpForSignaling(call.answer_sdp),
            });
            // Stay "connecting" until ICE reports connected (see oniceconnectionstatechange).
            setCallPhase((phase) => (phase === "active" ? phase : "connecting"));
          }

          if (["rejected", "ended", "missed"].includes(call.status)) {
            if (role === "caller" && call.status === "missed") {
              setCallError("No answer. They may be away from the app; try again or send a message.");
            } else if (role === "caller" && call.status === "rejected") {
              setCallError("Call declined.");
            } else {
              // The other person hung up (or gave up reconnecting): drop any stale status.
              setCallError((current) => (current === RECONNECTING_MESSAGE ? "" : current));
            }
            setCallPhase("ended");
            stopPolling();
          }
        } catch {
          // Ignore transient polling errors.
        }
      };

      // The ticker never runs two polls at once and keeps going in background tabs.
      pollTimerRef.current = startBackgroundTicker(poll, 500);
    },
    [clearReconnect, ingestCandidates, ingestSignals, setRemoteDescription, stopPolling]
  );

  const startCall = useCallback(
    async (peerUserId, type = "audio") => {
      if (!peerUserId || (callPhase !== "idle" && callPhase !== "ended")) return;
      setBusy(true);
      setCallError("");
      setCallType(type);
      setCallPhase("preparing");
      resetPeerState();

      try {
        const [stream, iceServers] = await Promise.all([getMedia(type), getIceServers()]);
        localStreamRef.current = stream;
        setLocalStream(stream);

        const pc = new RTCPeerConnection({ iceServers });
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        attachPeerHandlers(pc);
        pcRef.current = pc;

        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: type === "video" });
        await pc.setLocalDescription(offer);
        const offerSdp = prepareSdpForSignaling(pc.localDescription?.sdp || offer.sdp);

        const res = await api.post(`/chats/${peerUserId}/calls`, {
          call_type: type,
          offer: { type: offer.type, sdp: offerSdp },
        });

        const call = res.data.call;
        callIdRef.current = call.id;
        await flushLocalCandidates();

        setCallSession(call);
        setCallPhase("outgoing");
        roleRef.current = "caller";
        startPolling(call.id, "caller");
      } catch (err) {
        cleanupMedia();
        setCallError(getApiError(err, "Failed to start call."));
        setCallPhase("ended");
        setCallSession((current) => current || { id: "", caller_username: "", callee_username: "Contact" });
      } finally {
        setBusy(false);
      }
    },
    [attachPeerHandlers, callPhase, cleanupMedia, flushLocalCandidates, getMedia, resetPeerState, startPolling]
  );

  const acceptCall = useCallback(async () => {
    if (!callSession?.id) return;

    const callId = callSession.id;
    setBusy(true);
    setCallError("");
    let wasRinging = false;
    // Microphone prompts and relay setup take time; keep the call from expiring meanwhile,
    // however long the phone takes, until the answer is sent.
    const markAnswering = () => api.post(`/chats/calls/${callId}/answering`, null, { timeout: 8000 }).catch(() => {});
    markAnswering();
    const answeringTimer = window.setInterval(markAnswering, 10000);

    try {
      const freshRes = await api.get(`/chats/calls/${callId}`, {
        params: { _ts: Date.now() },
        headers: { "Cache-Control": "no-cache" },
      });
      const freshCall = freshRes.data.call;
      const mediaType = freshCall.call_type || callSession.call_type || "audio";

      if (freshCall.status !== "ringing") {
        throw new Error(
          freshCall.status === "ended" || freshCall.status === "missed"
            ? "This call is no longer available."
            : `Call is already ${freshCall.status}.`
        );
      }

      wasRinging = true;
      const offerSdp = freshCall.offer_sdp;
      if (!offerSdp) {
        throw new Error("Call offer was missing. Ask the caller to try again.");
      }

      setCallType(mediaType);
      setCallSession(freshCall);
      resetPeerState();

      const [stream, iceServers] = await Promise.all([getMedia(mediaType), getIceServers()]);
      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = new RTCPeerConnection({ iceServers });
      attachPeerHandlers(pc);
      pcRef.current = pc;
      callIdRef.current = callId;

      setCallPhase("connecting");
      await pc.setRemoteDescription({ type: "offer", sdp: prepareSdpForSignaling(offerSdp) });
      remoteDescriptionSetRef.current = true;
      await flushPendingRemoteCandidates();

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const answerSdp = prepareSdpForSignaling(pc.localDescription?.sdp || answer.sdp);

      window.clearInterval(answeringTimer);
      const res = await api.post(`/chats/calls/${callId}/accept`, {
        answer: { type: answer.type, sdp: answerSdp },
      });

      await flushLocalCandidates();

      setCallSession(res.data.call);
      setCallPhase((phase) => (phase === "active" ? phase : "connecting"));
      roleRef.current = "callee";
      startPolling(callId, "callee");
    } catch (err) {
      cleanupMedia();
      if (wasRinging) {
        // Without this the same ringing call pops up again and fails again until it expires.
        api.post(`/chats/calls/${callId}/reject`, null, { timeout: 8000 }).catch(() => {});
      }
      setCallError(formatCallError(err, "Failed to accept call."));
      setCallPhase("idle");
      setCallSession(null);
    } finally {
      window.clearInterval(answeringTimer);
      setBusy(false);
    }
  }, [
    attachPeerHandlers,
    callSession,
    cleanupMedia,
    flushLocalCandidates,
    flushPendingRemoteCandidates,
    getMedia,
    resetPeerState,
    startPolling,
  ]);

  const rejectCall = useCallback(async () => {
    if (!callSession?.id) {
      resetCall();
      return;
    }
    setBusy(true);
    try {
      await api.post(`/chats/calls/${callSession.id}/reject`);
    } catch {
      // Ignore reject failures and reset locally.
    } finally {
      resetCall();
    }
  }, [callSession, resetCall]);

  const endCall = useCallback(async () => {
    if (callSession?.id && ["outgoing", "connecting", "active"].includes(callPhase)) {
      try {
        await api.post(`/chats/calls/${callSession.id}/end`);
      } catch {
        // Ignore end failures and reset locally.
      }
    }
    if (callPhase === "ended") {
      resetCall();
      return;
    }
    resetCall();
  }, [callPhase, callSession, resetCall]);

  useEffect(() => {
    if (callPhase !== "incoming" || !callSession?.id) return undefined;

    const refreshIncomingCall = async () => {
      try {
        const res = await api.get(`/chats/calls/${callSession.id}`, {
          params: { _ts: Date.now() },
          headers: { "Cache-Control": "no-cache" },
        });
        const call = res.data.call;
        if (call.status !== "ringing") {
          setCallPhase(["ended", "missed", "rejected"].includes(call.status) ? "ended" : "idle");
          setCallSession(null);
          return;
        }
        setCallSession(call);
      } catch {
        // Ignore transient refresh errors.
      }
    };

    refreshIncomingCall();
    const timer = window.setInterval(refreshIncomingCall, 1500);
    return () => window.clearInterval(timer);
  }, [callPhase, callSession?.id]);

  useEffect(() => {
    if (!localStorage.getItem("token")) return undefined;
    if (callPhase !== "idle" && callPhase !== "ended") return undefined;

    const pollIncoming = async () => {
      try {
        const res = await api.get("/chats/calls/incoming", {
          params: { _ts: Date.now() },
          headers: { "Cache-Control": "no-cache" },
        });
        const calls = res.data.calls || [];
        if (calls.length > 0) {
          setCallSession(calls[0]);
          setCallType(calls[0].call_type || "audio");
          setCallPhase("incoming");
        }
      } catch (err) {
        const message = getApiError(err, "Could not check for incoming calls.");
        if (err?.response?.status >= 500) {
          setCallError(message);
        }
      }
    };

    warmIceServers();
    // Keeps checking at full speed while the tab or app is in the background.
    const stopTicker = startBackgroundTicker(pollIncoming, 1000);

    return () => {
      stopTicker();
    };
  }, [callPhase]);

  useEffect(() => {
    return () => {
      stopPolling();
      if (incomingTimerRef.current) {
        window.clearInterval(incomingTimerRef.current);
        incomingTimerRef.current = null;
      }
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      pcRef.current?.close();
    };
  }, [stopPolling]);

  useIncomingCallAlerts(callPhase, callSession);

  const value = {
    callSession,
    callPhase,
    callType,
    callError,
    busy,
    localStream,
    remoteStream,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    inCall: ["preparing", "incoming", "outgoing", "connecting", "active"].includes(callPhase),
  };

  return (
    <CallContext.Provider value={value}>
      {children}
      <CallErrorBanner message={callError} onDismiss={() => setCallError("")} />
      <CallStatusBanner
        callSession={callSession}
        callPhase={callPhase}
        callType={callType}
        onAccept={acceptCall}
        onReject={rejectCall}
        onEnd={endCall}
        busy={busy}
      />
      <CallOverlay
        callSession={callSession}
        callPhase={callPhase}
        callError={callError}
        callType={callType}
        localStream={localStream}
        remoteStream={remoteStream}
        onAccept={acceptCall}
        onReject={rejectCall}
        onEnd={endCall}
        busy={busy}
      />
    </CallContext.Provider>
  );
}

export function useCall() {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error("useCall must be used within CallProvider");
  }
  return context;
}
