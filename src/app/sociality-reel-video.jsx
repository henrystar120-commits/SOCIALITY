"use client";

import { useEffect, useRef } from "react";

/**
 * Use native HLS on browsers that advertise support (mostly Safari). On
 * Chromium/Firefox, prefer the server-created progressive H.264/AAC MP4.
 * Keep the original URL as the last fallback, never as a fake success state.
 */
export default function SocialityReelVideo({ src, compatibleSrc, fallbackSrc, mediaRef, onError, preload = "metadata", ...props }) {
  const nodeRef = useRef(null);
  const activeSourceRef = useRef("");
  const attemptedSourcesRef = useRef(new Set());

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    if (preload === "none") {
      activeSourceRef.current = "";
      attemptedSourcesRef.current = new Set();
      if (node.hasAttribute("src")) {
        node.removeAttribute("src");
        node.load();
      }
      return;
    }
    const isHls = /\.m3u8(?:\?|$)/i.test(String(src || ""));
    const supportsNativeHls = Boolean(node.canPlayType?.("application/vnd.apple.mpegurl"));
    const preferred = isHls && !supportsNativeHls
      ? (compatibleSrc || fallbackSrc || "")
      : (src || compatibleSrc || fallbackSrc || "");
    attemptedSourcesRef.current = new Set();
    if (!preferred) {
      activeSourceRef.current = "";
      node.removeAttribute("src");
      node.load();
      return;
    }
    activeSourceRef.current = preferred;
    attemptedSourcesRef.current.add(preferred);
    if (node.src !== new URL(preferred, window.location.href).href) {
      node.src = preferred;
      node.load();
    }
  }, [src, compatibleSrc, fallbackSrc, preload]);

  const attachRef = (node) => {
    nodeRef.current = node;
    if (typeof mediaRef === "function") mediaRef(node);
  };

  const handleError = (event) => {
    const node = event.currentTarget;
    const candidates = [compatibleSrc, fallbackSrc, src].filter(Boolean).map(String);
    const next = candidates.find((candidate) => candidate !== activeSourceRef.current && !attemptedSourcesRef.current.has(candidate));
    if (next) {
      attemptedSourcesRef.current.add(next);
      activeSourceRef.current = next;
      node.src = next;
      node.load();
      return;
    }
    onError?.(event);
  };

  return <video {...props} preload={preload} ref={attachRef} onError={handleError} />;
}
