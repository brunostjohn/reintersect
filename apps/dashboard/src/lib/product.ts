import { useIsDesktop } from "$lib/hooks/useIsDesktop.svelte";

const isStandaloneDisplay = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(display-mode: standalone)").matches;

const isIosDevice = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const getProduct = () => {
  if (useIsDesktop().current) return "desktop";
  if (isStandaloneDisplay()) return "pwa";
  return "web";
};

export const isStandaloneIos = () => isStandaloneDisplay() && isIosDevice();

export const productHeaders = () => ({ "x-reintersect-product": getProduct() });
