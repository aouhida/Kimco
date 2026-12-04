import { useEffect, useRef, useState } from "react";

const IDLE_MS = 30 * 60 * 1000;
const WARN_MS = 60 * 1000;
const KEY = "fl_last_activity";
const THROTTLE_MS = 5000;

/**
 * Idle sign-out after 30 minutes with a 1-minute warning (R-029).
 * The last-activity time lives in localStorage, so every open tab shares one clock.
 */
export function useIdleSignOut(active: boolean, onIdle: () => void) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const idleRef = useRef(onIdle);
  idleRef.current = onIdle;

  useEffect(() => {
    if (!active) return;
    const read = () => Number(localStorage.getItem(KEY) ?? Date.now());
    let lastWrite = 0;
    const touch = () => {
      const now = Date.now();
      if (now - lastWrite < THROTTLE_MS) return;
      lastWrite = now;
      localStorage.setItem(KEY, String(now));
    };
    localStorage.setItem(KEY, String(Date.now()));
    const events = ["pointerdown", "keydown", "touchstart", "scroll", "pointermove"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    let fired = false;
    const timer = window.setInterval(() => {
      const idleFor = Date.now() - read();
      if (idleFor >= IDLE_MS) {
        if (!fired) {
          fired = true;
          idleRef.current();
        }
      } else if (idleFor >= IDLE_MS - WARN_MS) {
        setSecondsLeft(Math.max(0, Math.ceil((IDLE_MS - idleFor) / 1000)));
      } else {
        setSecondsLeft(null);
      }
    }, 1000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
      setSecondsLeft(null);
    };
  }, [active]);

  const stayIn = () => {
    localStorage.setItem(KEY, String(Date.now()));
    setSecondsLeft(null);
  };
  return { secondsLeft, stayIn };
}
