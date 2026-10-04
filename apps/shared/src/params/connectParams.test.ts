import { describe, expect, it } from "vitest";
import { match as matchId } from "./connectId";
import { match as matchToken } from "./connectInviteToken";
import { match as matchKey } from "./connectKey";
import { match as matchPostId } from "./connectPostId";

const KEY = "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

describe("connect parameters", () => {
  it("takes a connection id of up to 64 url-safe characters", () => {
    expect(
      [
        "cm1a2b3c4d5e6f7g8h9i0j1k2",
        "post_42-a",
        "a".repeat(64),
        "a".repeat(65),
        "a b",
        "a.b",
        "",
      ].map((param) => matchId(param)),
    ).toEqual([true, true, true, false, false, false, false]);
  });

  it("takes a post id as long as a titled conversation's slug, up to 256 url-safe characters", () => {
    expect(
      [
        "qa-run-the-nightly-export-to-s3-failed-twice-this-week-with-a-timeout-on-the-a554fe3x",
        "a".repeat(256),
        "a".repeat(257),
        "a b",
        "a.b",
        "",
      ].map((param) => matchPostId(param)),
    ).toEqual([true, true, false, false, false, false]);
  });

  it.each([
    { name: "view key", match: matchKey },
    { name: "invite token", match: matchToken },
  ])("takes a base64url $name of up to 128 characters", ({ match }) => {
    expect(
      [KEY, "a".repeat(128), "a".repeat(129), `${KEY}=`, "a/b", "og.png", ""].map((param) =>
        match(param),
      ),
    ).toEqual([true, true, false, false, false, false, false]);
  });
});
