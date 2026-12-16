import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import FaceScanGuide from "../components/FaceScanGuide";
import AuthLayout, { AuthAlert } from "../components/AuthLayout";
import useFaceFollowCamera from "../hooks/useFaceFollowCamera";
import api, { clearSession, getApiError, saveSession } from "../services/api";
import { getCameraErrorMessage, requestUserCamera } from "../utils/camera";
import { blobToBase64, canvasToJpegBlob, captureFollowedFace } from "../utils/faceCapture";

// The scan starts by itself: point the camera at your face and it signs you in.
const SETTLE_MS = 1200; // let the camera adjust its exposure before the first try
const RETRY_MS = 1500; // pause between tries
const MAX_TRIES = 6; // then wait for "Scan again", so a missing face does not run up recognition calls
const MIN_BRIGHTNESS = 28; // 0-255; darker frames are a covered or still-starting camera

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

// Average brightness of a small copy of the frame, to skip black or very dark frames.
function frameBrightness(canvas) {
  try {
    const sample = document.createElement("canvas");
    sample.width = 32;
    sample.height = 32;
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, 32, 32);
    const { data } = ctx.getImageData(0, 0, 32, 32);
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
      total += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    return total / (data.length / 4);
  } catch {
    return 255;
  }
}

function isNoFaceError(err) {
  // Recognition returns "not recognized" for an unknown face, and fails the search
  // outright when the picture holds no face at all; both just mean "try again".
  const status = err?.response?.status;
  const message = String(err?.response?.data?.error || "");
  return status === 401 || (status === 500 && /search face/i.test(message)) || !err?.response;
}

export default function FaceLogin() {
  const [phase, setPhase] = useState("starting"); // starting | scanning | checking | paused | done
  const [tries, setTries] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState("");
  const [runId, setRunId] = useState(0);
  const videoRef = useRef(null);
  const navigate = useNavigate();
  const { transform, tracking } = useFaceFollowCamera(videoRef, phase !== "done");
  const transformRef = useRef(transform);
  const trackingRef = useRef(tracking);
  transformRef.current = transform;
  trackingRef.current = tracking;

  useEffect(() => {
    clearSession();
  }, []);

  useEffect(() => {
    let stream;
    let cancelled = false;

    async function startWebcam() {
      try {
        stream = await requestUserCamera();
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        const ready = () => {
          if (video.videoWidth > 0) setCameraReady(true);
        };
        video.addEventListener("loadeddata", ready, { once: true });
        ready();
      } catch (err) {
        setError(getCameraErrorMessage(err));
        setPhase("paused");
      }
    }

    startWebcam();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // One automatic attempt: snapshot the face and ask the server who it is.
  const attempt = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return "skip";
    // When the browser can see faces itself, only send frames that contain one.
    if (trackingRef.current.supported && !trackingRef.current.faceVisible) return "skip";

    const canvas = captureFollowedFace(video, transformRef.current);
    if (!canvas || frameBrightness(canvas) < MIN_BRIGHTNESS) return "skip";
    const blob = await canvasToJpegBlob(canvas);
    if (!blob) return "skip";

    try {
      const image = await blobToBase64(blob);
      const res = await api.post("/auth/scan-login", { image });
      saveSession({ token: res.data.token, user: res.data.user });
      return "ok";
    } catch (err) {
      if (isNoFaceError(err)) return "retry";
      setError(getApiError(err, "Face login failed."));
      return "stop";
    }
  }, []);

  useEffect(() => {
    if (!cameraReady) return undefined;
    let stopped = false;

    (async () => {
      setError("");
      setTries(0);
      setPhase("scanning");
      await sleep(SETTLE_MS);
      let used = 0;
      while (!stopped && used < MAX_TRIES) {
        if (document.hidden) {
          await sleep(500);
          continue;
        }
        setPhase("checking");
        const result = await attempt();
        if (stopped) return;
        if (result === "ok") {
          setPhase("done");
          navigate("/dashboard");
          return;
        }
        if (result === "stop") {
          setPhase("paused");
          return;
        }
        if (result === "retry") {
          used += 1;
          setTries(used);
        }
        setPhase("scanning");
        await sleep(result === "skip" ? 400 : RETRY_MS);
      }
      if (!stopped) {
        setError("We couldn't recognise you. Face the camera in good light, then tap Scan again.");
        setPhase("paused");
      }
    })();

    return () => {
      stopped = true;
    };
  }, [cameraReady, runId, attempt, navigate]);

  const scanning = phase === "scanning" || phase === "checking" || phase === "starting";
  let status;
  if (!cameraReady && !error) status = "Starting the camera…";
  else if (phase === "done") status = "Recognised. Signing you in…";
  else if (scanning) {
    status =
      tracking.supported && !tracking.faceVisible
        ? "Look at the camera and keep your face inside the ring."
        : tries > 0
          ? "Still looking… hold still, face the camera."
          : "Look at the camera. Scanning automatically…";
  } else status = "Scan paused.";

  return (
    <AuthLayout
      heroTitle="Face Login"
      heroSubtitle="Look at the camera to sign in"
      backLink={{ to: "/login", label: "← Back to Login" }}
    >
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <FaceScanGuide
        videoRef={videoRef}
        cameraActive={phase !== "done"}
        videoTransform={transform}
        status={status}
        primaryLabel={phase === "paused" && cameraReady ? "Scan again" : undefined}
        onPrimary={() => setRunId((id) => id + 1)}
        secondaryLabel="password login"
        onSecondary={() => navigate("/login")}
      />
    </AuthLayout>
  );
}
