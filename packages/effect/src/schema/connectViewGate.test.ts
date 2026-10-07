import { describe, expect, it } from "@effect/vitest";
import { connectViewSignInUrl } from "./connectViewGate";

const BINDING = "a".repeat(64);

describe("connectViewSignInUrl", () => {
  it("points at the backend's begin route on a bare API origin", () => {
    expect(
      connectViewSignInUrl({
        backendUrl: "https://api.reintersect.com",
        connectionId: "conn_1",
        key: "key_1",
        binding: BINDING,
      }),
    ).toBe(`https://api.reintersect.com/connect/view/conn_1/key_1/auth/begin?binding=${BINDING}`);
  });

  it("keeps a proxied backend's base path", () => {
    expect(
      connectViewSignInUrl({
        backendUrl: "http://127.0.0.1:20559/__api/",
        connectionId: "conn_1",
        key: "key_1",
        binding: BINDING,
      }),
    ).toBe(`http://127.0.0.1:20559/__api/connect/view/conn_1/key_1/auth/begin?binding=${BINDING}`);
  });
});
