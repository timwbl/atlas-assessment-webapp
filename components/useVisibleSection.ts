"use client";
import { useEffect, useRef, useState } from "react";

// Mount secondary reads only once their section reaches the actual viewport.
// Keep controls, open disclosures and focus intact when it scrolls out again.
export function useVisibleSection<T extends HTMLElement>(immediate = false) {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(immediate);
  useEffect(() => {
    if (visible) return;
    if (immediate || !ref.current || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        setVisible(true);
      }
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [immediate, visible]);
  return [ref, visible] as const;
}
