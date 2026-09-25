import { describe, expect, it } from "@effect/vitest";
import { Either } from "effect";
import { vi } from "vitest";
import { resolveReintersectStreamOptions } from "./clientConfig";

const fetch = vi.fn<typeof globalThis.fetch>();

const resolveStreamUrl = (url: string) =>
  Either.map(resolveReintersectStreamOptions({ fetch, url }), (options) => options.url);

describe("resolveReintersectStreamOptions", () => {
  it("accepts an https stream URL", () => {
    expect(resolveStreamUrl("https://api.reintersect.com/hooks/stream-id/token")).toStrictEqual(
      Either.right("https://api.reintersect.com/hooks/stream-id/token"),
    );
  });

  it.each([
    "http://localhost:4000/hooks/stream-id/token",
    "http://127.0.0.1:4000/hooks/stream-id/token",
    "http://[::1]:4000/hooks/stream-id/token",
  ])("accepts an http stream URL on a loopback host: %s", (url) => {
    expect(resolveStreamUrl(url)).toStrictEqual(Either.right(url));
  });

  it.each([
    "http://api.reintersect.com/hooks/stream-id/token",
    "http://localhost.example.com/hooks/stream-id/token",
    "ftp://api.reintersect.com/hooks/stream-id/token",
  ])("rejects a stream URL that would send the token in cleartext: %s", (url) => {
    const result = resolveStreamUrl(url);

    expect(result).toMatchObject({
      _tag: "Left",
      left: {
        _tag: "ReintersectSdkInvalidConfigurationError",
        message: "The stream URL must use https.",
        field: "url",
        value: "[redacted]",
      },
    });
    expect(JSON.stringify(result)).not.toContain("token");
  });

  it("rejects a value that is not a URL", () => {
    expect(resolveStreamUrl("not a url")).toMatchObject({
      _tag: "Left",
      left: {
        _tag: "ReintersectSdkInvalidConfigurationError",
        message: "The stream URL is invalid.",
        field: "url",
        value: "[redacted]",
      },
    });
  });
});
