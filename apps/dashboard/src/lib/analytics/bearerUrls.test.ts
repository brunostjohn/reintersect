import { describe, expect, it } from "vitest";
import { carriesBearerSecret, redactBearerText, redactBearerValues } from "./bearerUrls";

const API = "https://api.reintersect.com";

describe("redactBearerText", () => {
  it.each([
    ["/connect/join/token-1/slack", "/connect/join/:token/slack"],
    ["/connect/conn_1/key-1/start", "/connect/:connectionId/:key/start"],
    ["/connect/conn_1/key-1/c/post_1", "/connect/:connectionId/:key/c/:postId"],
    [`${API}/connect/invite/token-1/claim`, `${API}/connect/invite/:token/claim`],
    [
      `${API}/connect/view/conn_1/key-1/conversations/post_1`,
      `${API}/connect/view/:connectionId/:key/conversations/post_1`,
    ],
    [`${API}/connect/avatar/actor_1/key-1`, `${API}/connect/avatar/:actorId/:key`],
    [
      `${API}/connect/slack/install/nonce-1/channels`,
      `${API}/connect/slack/install/:nonce/channels`,
    ],
  ])("redacts %s", (input, expected) => {
    expect(redactBearerText(input)).toBe(expected);
  });

  it("keeps the connect paths that carry no secret", () => {
    expect(redactBearerText("/connect/join")).toBe("/connect/join");
    expect(redactBearerText("/connected")).toBe("/connected");
    expect(redactBearerText(`${API}/connect/slack/install/begin`)).toBe(
      `${API}/connect/slack/install/begin`,
    );
    expect(redactBearerText("/settings/agents/connectors/add")).toBe(
      "/settings/agents/connectors/add",
    );
  });

  it("drops secret parameters and keeps the rest of the query", () => {
    expect(redactBearerText("/connect/join?install=nonce-1&slack=denied")).toBe(
      "/connect/join?slack=denied",
    );
    expect(redactBearerText("/auth?connectInvite=token-1#top")).toBe("/auth#top");
  });

  it("redacts every occurrence inside free text", () => {
    expect(
      redactBearerText(
        `GET ${API}/connect/view/conn_1/key-1/circle failed after /connect/join/tok`,
      ),
    ).toBe(`GET ${API}/connect/view/:connectionId/:key/circle failed after /connect/join/:token`);
  });

  it("is idempotent", () => {
    const once = redactBearerText("/connect/conn_1/key-1/c/post_1?connectInvite=token-1");

    expect(redactBearerText(once)).toBe(once);
  });
});

describe("carriesBearerSecret", () => {
  it("detects secret paths and parameters", () => {
    expect(carriesBearerSecret("https://app.test/connect/join/token-1")).toBe(true);
    expect(carriesBearerSecret("https://app.test/auth?connectInvite=token-1")).toBe(true);
    expect(carriesBearerSecret("https://app.test/circles/design?tab=activity")).toBe(false);
  });
});

describe("redactBearerValues", () => {
  it("redacts strings in nested plain objects and arrays", () => {
    expect(
      redactBearerValues({
        request: { url: `${API}/connect/invite/token-1` },
        breadcrumbs: [{ data: { to: "/connect/join/token-1", from: "/onboarding/workspace" } }],
        count: 2,
      }),
    ).toEqual({
      request: { url: `${API}/connect/invite/:token` },
      breadcrumbs: [{ data: { to: "/connect/join/:token", from: "/onboarding/workspace" } }],
      count: 2,
    });
  });

  it("leaves class instances untouched", () => {
    const at = new Date("2026-09-28T00:00:00.000Z");

    expect(redactBearerValues({ at }).at).toBe(at);
  });
});
