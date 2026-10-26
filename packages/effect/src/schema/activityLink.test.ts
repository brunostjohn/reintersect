import type { ActivityLinkRow, ActivityLinkTarget } from "./activityLink";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  activityLinkFocusOf,
  decodeActivityLinkFocus,
  encodeActivityLinkFocus,
  resolveActivityLink,
} from "./activityLink";

const SUBJECT = { kind: "conversation", id: "post-1" } as const;

const TARGET: ActivityLinkTarget = {
  memberId: "ada",
  subject: SUBJECT,
  focus: {
    _tag: "stream",
    position: { streamKind: "conversation", streamId: "post-1", key: "01JA0000000000000000000002" },
  },
};

const ROW: ActivityLinkRow = { id: "row-1", deletedAt: null, unavailableAt: null };

describe("resolveActivityLink", () => {
  it("opens the member's row and scrolls to the occurrence", () => {
    expect(resolveActivityLink({ target: TARGET, row: Option.some(ROW) })).toEqual({
      _tag: "row",
      rowId: "row-1",
      subject: SUBJECT,
      focus: TARGET.focus,
    });
  });

  it("resolves an old subject-only link to the same row", () => {
    const target = { ...TARGET, focus: null };

    expect(resolveActivityLink({ target, row: Option.some(ROW) })).toMatchObject({
      _tag: "row",
      rowId: "row-1",
      focus: null,
    });
  });

  it("opens the source with a removed note for a deleted row, without restoring it", () => {
    const row = Option.some({ ...ROW, deletedAt: 5 });

    expect(resolveActivityLink({ target: TARGET, row })).toEqual({
      _tag: "source",
      subject: SUBJECT,
      focus: TARGET.focus,
      removedFromActivity: true,
    });
  });

  it("opens the source when the row has not been written yet", () => {
    expect(resolveActivityLink({ target: TARGET, row: Option.none() })).toMatchObject({
      _tag: "source",
      removedFromActivity: false,
    });
  });

  it("reports an unavailable source on the existing row", () => {
    const row = Option.some({ ...ROW, unavailableAt: 5 });

    expect(resolveActivityLink({ target: TARGET, row })).toEqual({
      _tag: "unavailable",
      rowId: "row-1",
      subject: SUBJECT,
    });
  });
});

describe("Activity link focus param", () => {
  it("round-trips an occurrence and a stream position, keeping colons in keys", () => {
    const occurrence = { _tag: "occurrence", occurrenceKey: "status:change-1:agreed" } as const;
    const stream = {
      _tag: "stream",
      position: { streamKind: "dm", streamId: "member-1", key: "0001760000000000:message-1" },
    } as const;

    expect(encodeActivityLinkFocus(occurrence)).toBe("o::status:change-1:agreed");
    expect(encodeActivityLinkFocus(stream)).toBe("s:dm:member-1::0001760000000000:message-1");
    expect(decodeActivityLinkFocus(encodeActivityLinkFocus(occurrence))).toEqual(
      Option.some(occurrence),
    );
    expect(decodeActivityLinkFocus(encodeActivityLinkFocus(stream))).toEqual(Option.some(stream));
  });

  it("carries the target id the source scrolls to", () => {
    const occurrence = {
      _tag: "occurrence",
      occurrenceKey: "mention:comment-1",
      target: "comment-1",
    } as const;
    const stream = {
      _tag: "stream",
      position: {
        streamKind: "conversation",
        streamId: "post-1",
        key: "01JA0000000000000000000002",
      },
      target: "comment-2",
    } as const;

    expect(encodeActivityLinkFocus(occurrence)).toBe("o:comment-1:mention:comment-1");
    expect(encodeActivityLinkFocus(stream)).toBe(
      "s:conversation:post-1:comment-2:01JA0000000000000000000002",
    );
    expect(decodeActivityLinkFocus(encodeActivityLinkFocus(occurrence))).toEqual(
      Option.some(occurrence),
    );
    expect(decodeActivityLinkFocus(encodeActivityLinkFocus(stream))).toEqual(Option.some(stream));
  });

  it("escapes a target id that contains colons", () => {
    const occurrence = {
      _tag: "occurrence",
      occurrenceKey: "toolCall:message-1:functions.search:0",
      target: "functions.search:0%",
    } as const;

    expect(encodeActivityLinkFocus(occurrence)).toBe(
      "o:functions.search%3A0%25:toolCall:message-1:functions.search:0",
    );
    expect(decodeActivityLinkFocus(encodeActivityLinkFocus(occurrence))).toEqual(
      Option.some(occurrence),
    );
  });

  it("takes the target from the signal", () => {
    const position = {
      streamKind: "dm",
      streamId: "member-1",
      key: "0001760000000000:message-1",
    } as const;

    expect(
      activityLinkFocusOf({ position, occurrenceKey: "dm:message-1", target: "message-1" }),
    ).toEqual({ _tag: "stream", position, target: "message-1" });
    expect(
      activityLinkFocusOf({ position: null, occurrenceKey: "decision:d-1", target: null }),
    ).toEqual({ _tag: "occurrence", occurrenceKey: "decision:d-1" });
  });

  it("rejects a param that isn't a focus", () => {
    expect(decodeActivityLinkFocus("x:whatever")).toEqual(Option.none());
    expect(decodeActivityLinkFocus("s:inbox:id::key")).toEqual(Option.none());
    expect(decodeActivityLinkFocus("s:dm:only")).toEqual(Option.none());
    expect(decodeActivityLinkFocus("o:")).toEqual(Option.none());
    expect(decodeActivityLinkFocus("o:target")).toEqual(Option.none());
  });
});
