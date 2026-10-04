import type { CaptureResult } from "posthog-js";
import { describe, expect, it } from "vitest";
import { redactBearerSecrets } from "./redactBearerUrls";

const ORIGIN = "https://app.reintersect.com";

const capture = (overrides: Partial<CaptureResult>): CaptureResult => ({
  uuid: "event-uuid",
  event: "$pageview",
  properties: {},
  ...overrides,
});

const redactedProperties = (properties: CaptureResult["properties"]) =>
  redactBearerSecrets(capture({ properties }))?.properties;

describe("redactBearerSecrets", () => {
  it("replaces the join token in the current url and pathname", () => {
    expect(
      redactedProperties({
        $current_url: `${ORIGIN}/connect/join/cjointoken0000000001`,
        $pathname: "/connect/join/cjointoken0000000001/slack",
      }),
    ).toEqual({
      $current_url: `${ORIGIN}/connect/join/:token`,
      $pathname: "/connect/join/:token/slack",
    });
  });

  it("replaces the viewer connection, key and post in every viewer path", () => {
    expect(
      redactedProperties({
        $current_url: `${ORIGIN}/connect/conn_1/secret-key/c/post_1`,
        $referrer: `${ORIGIN}/connect/conn_1/secret-key`,
        $prev_pageview_pathname: "/connect/conn_1/secret-key/start",
      }),
    ).toEqual({
      $current_url: `${ORIGIN}/connect/:connectionId/:key/c/:postId`,
      $referrer: `${ORIGIN}/connect/:connectionId/:key`,
      $prev_pageview_pathname: "/connect/:connectionId/:key/start",
    });
  });

  it("strips the install nonce and connect invite while keeping other parameters", () => {
    expect(
      redactedProperties({
        $current_url: `${ORIGIN}/connect/join/token-1/slack?install=nonce-1&slack=denied`,
        $session_entry_url: `${ORIGIN}/auth?connectInvite=invite-1`,
      }),
    ).toEqual({
      $current_url: `${ORIGIN}/connect/join/:token/slack?slack=denied`,
      $session_entry_url: `${ORIGIN}/auth`,
    });
  });

  it("redacts the initial url properties set once on the person", () => {
    const result = redactBearerSecrets(
      capture({
        $set_once: {
          $initial_current_url: `${ORIGIN}/connect/join/token-1`,
          $initial_pathname: "/connect/conn_1/secret-key",
          $initial_referrer: "$direct",
          $initial_referring_domain: "$direct",
        },
      }),
    );

    expect(result?.$set_once).toEqual({
      $initial_current_url: `${ORIGIN}/connect/join/:token`,
      $initial_pathname: "/connect/:connectionId/:key",
      $initial_referrer: "$direct",
      $initial_referring_domain: "$direct",
    });
  });

  it("redacts link targets captured by autocapture", () => {
    expect(
      redactedProperties({
        $elements: [
          { tag_name: "a", attr__href: "/auth?connectInvite=invite-1" },
          { tag_name: "div" },
        ],
        $elements_chain:
          'a:attr__href="/connect/conn_1/secret-key/c/post_1"href="/connect/conn_1/secret-key/c/post_1"nth-child="1"',
      }),
    ).toEqual({
      $elements: [{ tag_name: "a", attr__href: "/auth" }, { tag_name: "div" }],
      $elements_chain:
        'a:attr__href="/connect/:connectionId/:key/c/:postId"href="/connect/:connectionId/:key/c/:postId"nth-child="1"',
    });
  });

  it("keeps the converted landing path, which carries no token", () => {
    expect(
      redactedProperties({
        $current_url: `${ORIGIN}/connected`,
        $prev_pageview_pathname: "/connected",
      }),
    ).toEqual({
      $current_url: `${ORIGIN}/connected`,
      $prev_pageview_pathname: "/connected",
    });
  });

  it("redacts secrets shown in autocaptured element text", () => {
    expect(
      redactedProperties({
        $el_text: `${ORIGIN}/connect/conn_1/secret-key`,
        $elements: [{ tag_name: "code", $el_text: `${ORIGIN}/connect/join/token-1` }],
        $elements_chain: `code:text="${ORIGIN}/connect/join/token-1"nth-child="1"`,
      }),
    ).toEqual({
      $el_text: `${ORIGIN}/connect/:connectionId/:key`,
      $elements: [{ tag_name: "code", $el_text: `${ORIGIN}/connect/join/:token` }],
      $elements_chain: `code:text="${ORIGIN}/connect/join/:token"nth-child="1"`,
    });
  });

  it("redacts nested exception details forwarded from error tracking", () => {
    expect(
      redactedProperties({
        $exception_list: [
          { type: "Error", value: "Transport error (GET https://api.test/connect/invite/token-1)" },
        ],
      }),
    ).toEqual({
      $exception_list: [
        { type: "Error", value: "Transport error (GET https://api.test/connect/invite/:token)" },
      ],
    });
  });

  it("leaves recording snapshot payloads to the recorder", () => {
    const snapshot = [{ type: 4, data: { href: `${ORIGIN}/circles/design` } }];

    expect(redactedProperties({ $snapshot_data: snapshot })?.$snapshot_data).toBe(snapshot);
  });

  it("leaves unrelated urls and the connect join landing untouched", () => {
    const properties = {
      $current_url: `${ORIGIN}/circles/design?tab=activity`,
      $pathname: "/connect/join",
      $referrer: "https://www.google.com/search?q=reintersect",
      target_connection_id: "conn_1",
    };

    expect(redactedProperties(properties)).toEqual(properties);
  });

  it("keeps dropped events dropped", () => {
    expect(redactBearerSecrets(null)).toBeNull();
  });
});
