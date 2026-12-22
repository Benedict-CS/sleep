"use client";

import { useSyncExternalStore } from "react";
import { isSnowEnabled, subscribeSnowEnabled } from "./snow-preference";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function useSnowEnabled(): boolean {
  return useSyncExternalStore(subscribeSnowEnabled, isSnowEnabled, () => true);
}

function subscribeReducedMotion(listener: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false
  );
}
