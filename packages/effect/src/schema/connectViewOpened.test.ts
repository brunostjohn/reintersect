import { describe, expect, it } from "@effect/vitest";
import { Either, Option, Schema } from "effect";
import {
  ConnectViewOpenedSchema,
  connectViewOpenedFrom,
  withConnectViewOpenedFrom,
  withoutConnectViewOpenedFrom,
} from "./connectViewOpened";

const VIEW_URL = "https://share.reintersect.test/connect/conn_1/key_1/c/post_1?view=all#reply-r1";

const SLACK_SLUG_POST_ID =
  "qa-run-the-nightly-export-to-s3-failed-twice-this-week-with-a-timeout-on-the-a554fe3x";

describe("ConnectViewOpenedSchema", () => {
  it("accepts an open of a conversation whose Slack slug id is longer than 64 characters", () => {
    const decode = Schema.decodeUnknownEither(ConnectViewOpenedSchema);

    expect(SLACK_SLUG_POST_ID.length).toBeGreaterThan(64);
    expect(
      Either.getOrThrow(decode({ kind: "conversation", postId: SLACK_SLUG_POST_ID })),
    ).toStrictEqual({ kind: "conversation", postId: SLACK_SLUG_POST_ID });
    expect(
      Either.getOrThrow(decode({ kind: "call", postId: SLACK_SLUG_POST_ID, callId: "call_1" })),
    ).toStrictEqual({ kind: "call", postId: SLACK_SLUG_POST_ID, callId: "call_1" });
    expect(Either.isLeft(decode({ kind: "conversation", postId: "a".repeat(257) }))).toBe(true);
  });
});

describe("withoutConnectViewOpenedFrom", () => {
  it("drops the tracking parameter and keeps the rest of the address", () => {
    const tracked = new URL(withConnectViewOpenedFrom({ url: VIEW_URL, from: "slack_card" }));

    expect(connectViewOpenedFrom(tracked.searchParams)).toBe("slack_card");
    expect(Option.map(withoutConnectViewOpenedFrom(tracked), String)).toStrictEqual(
      Option.some(VIEW_URL),
    );
  });

  it("leaves an untracked address alone, so a reload never rewrites history", () => {
    expect(withoutConnectViewOpenedFrom(new URL(VIEW_URL))).toStrictEqual(Option.none());
  });
});
