import { describe, expect, it } from "vitest";
import { isConnectJoinPath, joinReintersectUrl } from "./links";

describe("joinReintersectUrl", () => {
  it("opens the dashboard's Reintersect join form for the invite, marked as from the landing", () => {
    expect(
      joinReintersectUrl({
        dashboardOrigin: "https://app.reintersect.com",
        token: "invite_token-1",
      }),
    ).toBe("https://app.reintersect.com/connect/join/invite_token-1/reintersect?from=landing");
  });

  it("never lets the token escape its segment", () => {
    expect(joinReintersectUrl({ dashboardOrigin: "http://localhost:5173", token: "a/b?c" })).toBe(
      "http://localhost:5173/connect/join/a%2Fb%3Fc/reintersect?from=landing",
    );
  });
});

describe("isConnectJoinPath", () => {
  it.each(["/connect/join", "/connect/join/", "/connect/join/invite_token-1", "/connect/join/a.b"])(
    "recognises %s",
    (pathname) => {
      expect(isConnectJoinPath(pathname)).toBe(true);
    },
  );

  it.each(["/connect/joined", "/connect/conn_1/key_1", "/call/join", "/"])(
    "ignores %s",
    (pathname) => {
      expect(isConnectJoinPath(pathname)).toBe(false);
    },
  );
});
