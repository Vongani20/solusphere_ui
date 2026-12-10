// Runs `onTick` every `intervalMs`, and keeps doing so while the tab is in the background.
//
// Browsers slow normal timers in hidden tabs (Chrome to about once a minute after a few
// minutes), which is long enough for a 45-second call to ring out unseen. Timers inside a
// Web Worker are not slowed that way, so the worker sends the beat and the page does the work.
// The page also checks straight away whenever it becomes visible or comes back online.
// Returns a function that stops everything.
export function startBackgroundTicker(onTick, intervalMs) {
  let stopped = false;
  let worker = null;
  let fallbackTimer = null;
  let workerUrl = null;
  let running = false;

  const tick = async () => {
    if (stopped || running) return; // never stack slow requests
    running = true;
    try {
      await onTick();
    } finally {
      running = false;
    }
  };

  try {
    const source = `let t=null;onmessage=(e)=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data);};`;
    workerUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    worker = new Worker(workerUrl);
    worker.onmessage = tick;
    worker.onerror = () => {
      // Fall back to a normal timer if the worker cannot run here.
      worker?.terminate();
      worker = null;
      if (!stopped && !fallbackTimer) fallbackTimer = window.setInterval(tick, intervalMs);
    };
    worker.postMessage(intervalMs);
  } catch {
    worker = null;
    fallbackTimer = window.setInterval(tick, intervalMs);
  }

  const wake = () => {
    if (!document.hidden) tick();
  };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("focus", wake);
  window.addEventListener("online", wake);
  tick();

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener("focus", wake);
    window.removeEventListener("online", wake);
    if (fallbackTimer) window.clearInterval(fallbackTimer);
    if (worker) {
      worker.postMessage(0);
      worker.terminate();
    }
    if (workerUrl) URL.revokeObjectURL(workerUrl);
  };
}
