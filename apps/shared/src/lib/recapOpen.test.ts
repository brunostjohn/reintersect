import { Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { postBeacon, recapOpenUrl } from "./recapOpen";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recapOpenUrl", () => {
  it("points at the recap's open beacon on the backend", () => {
    expect(recapOpenUrl({ backendUrl: "https://api.reintersect.com/", token: "rcp 4k2m" })).toBe(
      "https://api.reintersect.com/call-recap/rcp%204k2m/open",
    );
  });
});

describe("postBeacon", () => {
  it("posts once with no body, outliving the page and leaking no trace headers", async () => {
    const backend = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(new Response(null, { status: 204 })),
    );

    vi.stubGlobal("fetch", backend);

    await Effect.runPromise(Fiber.join(postBeacon("https://api.reintersect.com/beacon")));

    const [[input, init]] = backend.mock.calls;

    expect(backend).toHaveBeenCalledOnce();
    expect(String(input)).toBe("https://api.reintersect.com/beacon");
    expect(init).toMatchObject({ method: "POST", keepalive: true, body: undefined });
    expect(Object.keys(init?.headers ?? {})).not.toContain("traceparent");
  });

  it("swallows a failed beacon", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("offline"))),
    );

    await expect(
      Effect.runPromise(Fiber.join(postBeacon("https://api.reintersect.com/beacon"))),
    ).resolves.toBeUndefined();
  });
});
