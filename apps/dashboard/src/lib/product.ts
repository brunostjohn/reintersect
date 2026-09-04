import { useIsDesktop } from "$lib/hooks/useIsDesktop.svelte";

export const getProduct = () => {
  if (useIsDesktop().current) return "desktop";
  if (typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches)
    return "pwa";
  return "web";
};

export const productHeaders = () => ({ "x-reintersect-product": getProduct() });
