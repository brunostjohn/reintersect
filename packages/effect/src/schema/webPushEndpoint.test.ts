import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { WebPushEndpointSchema } from "./webPushEndpoint";

const isAccepted = Schema.is(WebPushEndpointSchema);

describe("WebPushEndpointSchema", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc123",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/QOtxfmVstlIC1z_qxfCy",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAAABlZ",
  ])("accepts %s", (endpoint) => {
    expect(isAccepted(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc123",
    "https://fcm.googleapis.com:8443/fcm/send/abc123",
    "https://attacker.example/collect",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/internal",
    "https://fcm.googleapis.com.attacker.example/fcm/send/abc123",
    "https://xnotify.windows.com/w/?token=abc",
    "not a url",
  ])("rejects %s", (endpoint) => {
    expect(isAccepted(endpoint)).toBe(false);
  });
});
