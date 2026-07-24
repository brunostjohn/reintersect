import { Schema } from "effect";

/**
 * Hosts real browsers mint push endpoints on: Chromium/FCM, Edge/WNS,
 * Safari/APNs, and Firefox/autopush. Registration rejects anything else so
 * the delivery worker can never be steered at an attacker-chosen host.
 */
// This filter also runs on client-side payload encode, so it must avoid
// URL.canParse, which is missing from push-capable browsers older than
// Safari 17 / Chrome 120.
const parseUrl = (value: string) => {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
};

const isBrowserPushServiceUrl = (endpoint: string) => {
  const url = parseUrl(endpoint);
  if (!url) return false;

  const { protocol, port, hostname } = url;
  return (
    protocol === "https:" &&
    port === "" &&
    (hostname === "fcm.googleapis.com" ||
      hostname.endsWith(".notify.windows.com") ||
      hostname.endsWith(".push.apple.com") ||
      hostname.endsWith(".push.services.mozilla.com"))
  );
};

export const WebPushEndpointSchema = Schema.String.pipe(
  Schema.filter(isBrowserPushServiceUrl, {
    identifier: "WebPushEndpoint",
    description: "a browser push service endpoint URL",
  }),
);
