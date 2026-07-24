import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { WebPushSendError } from "./webPush";

describe("WebPushSendError", () => {
  it("encodes only the safe delivery status", () => {
    const encoded = Schema.encodeSync(WebPushSendError)(new WebPushSendError({ statusCode: 410 }));

    expect(encoded).toEqual({
      _tag: "WebPushSendError",
      statusCode: 410,
    });
    expect(JSON.stringify(encoded)).not.toContain("endpoint");
    expect(JSON.stringify(encoded)).not.toContain("headers");
    expect(JSON.stringify(encoded)).not.toContain("body");
    expect(JSON.stringify(encoded)).not.toContain("originalError");
  });
});
