import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

// The soft mobile design is used on phone-width screens and always inside the installed app.
// The second part is a phone held sideways, which is wider than 767px.
const PHONE_QUERY = "(max-width: 767px), (max-height: 500px) and (pointer: coarse)";

function isSoftUi() {
  return Capacitor.isNativePlatform() || window.matchMedia(PHONE_QUERY).matches;
}

/** Adds `soft-ui` to <html> (styles live in soft.css) and keeps it in sync with the screen size. */
export function initSoftUi() {
  const apply = () => document.documentElement.classList.toggle("soft-ui", isSoftUi());
  apply();
  window.matchMedia(PHONE_QUERY).addEventListener?.("change", apply);
}

export function useSoftUi() {
  const [soft, setSoft] = useState(isSoftUi);
  useEffect(() => {
    const media = window.matchMedia(PHONE_QUERY);
    const update = () => setSoft(isSoftUi());
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);
  return soft;
}
