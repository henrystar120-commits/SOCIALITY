"use client";

import { useEffect, useRef } from "react";

/**
 * Prefer native HLS where the browser supports it (notably Safari/iOS).
 * Other browsers use the durable original MP4/WebM URL rather than trying to
 * feed an HLS manifest to a video element without an HLS JavaScript engine.
 */
export default function SocialityReelVideo({ src, fallbackSrc, mediaRef, onError, ...props }) {
  const nodeRef = useRef(null);
  const activeSourceRef = useRef("");

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    const isHls = /\.m3u8(?:\?|$)/i.test(String(src || ""));
    const supportsNativeHls = Boolean(node.canPlayType?.("application/vnd.apple.mpegurl"));
    const selected = isHls && !supportsNativeHls ? (fallbackSrc || src) : (src || fallbackSrc || "");
    activeSourceRef.current = selected;
    if (selected) {
      node.src = selected;
      node.load();
    }
  }, [src, fallbackSrc]);

  const attachRef = (node) => {
    nodeRef.current = node;
    if (typeof mediaRef === "function") mediaRef(node);
  };

  const handleError = (event) => {
    const fallback = String(fallbackSrc || "");
    if (fallback && fallback !== activeSourceRef.current) {
      activeSourceRef.current = fallback;
      event.currentTarget.src = fallback;
      event.currentTarget.load();
      return;
    }
    onError?.(event);
  };

  return <video {...props} ref={attachRef} onError={handleError} />;
}
