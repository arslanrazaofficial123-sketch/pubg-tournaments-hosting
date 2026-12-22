"use client";

import { useEffect } from "react";

/** A link like epixesports.com/?ref=EPX1A2B3C remembers the code, and the registration form fills it in. */
export default function RefCapture() {
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref && /^[A-Za-z0-9]{4,12}$/.test(ref)) localStorage.setItem("epix_ref", ref.toUpperCase());
    } catch { /* storage may be blocked */ }
    // lets the browser offer "Install app" (the same worker also shows push notifications)
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
