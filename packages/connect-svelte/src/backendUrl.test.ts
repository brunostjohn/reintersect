import { describe, expect, it } from "vitest";
import { resolveBackendUrl, resolveNullableBackendUrl } from "./backendUrl";

const AVATAR = "/connect/avatar/actor_mara/avatar-key";

const ASSET = "/connect/asset/conn_1/asset-key/file_1";

describe("resolveBackendUrl", () => {
  it("passes absolute URLs through untouched", () => {
    expect(resolveBackendUrl("https://api.test", "https://avatars.slack-edge.com/a.png")).toBe(
      "https://avatars.slack-edge.com/a.png",
    );
    expect(resolveBackendUrl("https://api.test", "http://127.0.0.1:3000/x.png")).toBe(
      "http://127.0.0.1:3000/x.png",
    );
    expect(resolveBackendUrl("https://api.test", "data:image/png;base64,AAAA")).toBe(
      "data:image/png;base64,AAAA",
    );
    expect(resolveBackendUrl("https://api.test", "//cdn.test/x.png")).toBe("//cdn.test/x.png");
  });

  it("joins a backend-relative path onto the backend URL", () => {
    expect(resolveBackendUrl("https://api.reintersect.com", AVATAR)).toBe(
      `https://api.reintersect.com${AVATAR}`,
    );
  });

  it("keeps a path prefix on the backend URL, such as the share app's proxy", () => {
    expect(resolveBackendUrl("https://shared.feature.reintersect.local:1355/__api", ASSET)).toBe(
      `https://shared.feature.reintersect.local:1355/__api${ASSET}`,
    );
  });

  it("never doubles or drops the slash between the two", () => {
    expect(resolveBackendUrl("https://api.test/", AVATAR)).toBe(`https://api.test${AVATAR}`);
    expect(resolveBackendUrl("https://api.test//", AVATAR)).toBe(`https://api.test${AVATAR}`);
    expect(resolveBackendUrl("https://api.test", "connect/avatar/actor_mara/k")).toBe(
      "https://api.test/connect/avatar/actor_mara/k",
    );
  });

  it("preserves the query", () => {
    expect(resolveBackendUrl("https://api.test/__api/", `${ASSET}?w=320&f=webp`)).toBe(
      `https://api.test/__api${ASSET}?w=320&f=webp`,
    );
    expect(resolveBackendUrl("https://api.test", "/toolkit-logo/github?v=2")).toBe(
      "https://api.test/toolkit-logo/github?v=2",
    );
  });
});

describe("resolveNullableBackendUrl", () => {
  it("resolves a present URL and keeps a missing one missing", () => {
    expect(resolveNullableBackendUrl("https://api.test", AVATAR)).toBe(`https://api.test${AVATAR}`);
    expect(resolveNullableBackendUrl("https://api.test", null)).toBeNull();
  });
});
