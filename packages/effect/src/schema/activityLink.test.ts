import type { ActivityLinkRow, ActivityLinkTarget } from "./activityLink";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { resolveActivityLink } from "./activityLink";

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
