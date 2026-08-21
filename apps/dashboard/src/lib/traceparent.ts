import { getTraceData } from "@sentry/sveltekit";
import { dev } from "$lib/utils";

const randomHex = (byteLength: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(byteLength)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export const zeroTraceparent = () => {
  const { traceparent } = getTraceData({ propagateTraceparent: true });
  if (traceparent) return traceparent;
  if (!dev) return undefined;

  return `00-${randomHex(16)}-${randomHex(8)}-01`;
};
