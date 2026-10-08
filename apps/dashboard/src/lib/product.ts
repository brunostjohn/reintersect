import { HttpClient, HttpClientRequest } from "@effect/platform";
import { useIsDesktop } from "$lib/hooks/useIsDesktop.svelte";

export const PRODUCT_HEADER = "x-reintersect-product";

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

export const productHeaders = () => ({ [PRODUCT_HEADER]: getProduct() });

export const withProductHeader = <E, R>(client: HttpClient.HttpClient.With<E, R>) =>
  client.pipe(
    HttpClient.mapRequest((request) =>
      request.pipe(HttpClientRequest.setHeader(PRODUCT_HEADER, getProduct())),
    ),
  );
