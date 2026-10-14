import type { ActivityFacts } from "#lib/notifications/types";
import { describe, expect, it } from "@effect/vitest";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { type FollowUpSubjectSource, followUpSubjectKey } from "@reintersect/zero/mutations";
import { Option } from "effect";
import { ACTIVITY_KINDS } from "#lib/notifications/activityClassifier";
import { decodeActivityDataFields, EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";

const ME = "member-me";

const ADA = "member-ada";

interface ParityCase {
  readonly name: string;
  readonly source: FollowUpSubjectSource;
  readonly data: Record<string, unknown>;
  readonly facts: ActivityFacts;
  readonly subjectKey: string;
}

const CASES: ReadonlyArray<ParityCase> = [
  {
    name: "a DM follow-up",
    source: { partnerMemberId: ADA, chatMessageId: null, postId: null },
    data: { followUpKind: "noReplyBy", partnerMemberId: ADA, messageId: "dm-2" },
    facts: EMPTY_ACTIVITY_FACTS,
    subjectKey: `dm:${ADA}`,
  },
  {
    name: "a circle chat follow-up on a message in a conversation",
    source: { partnerMemberId: null, chatMessageId: "m-8", postId: "post-1" },
    data: { followUpKind: "remindMe", circleId: "c-1", postId: "post-1", messageId: "m-8" },
    facts: { ...EMPTY_ACTIVITY_FACTS, postId: Option.some("post-1") },
    subjectKey: "conversation:post-1",
  },
  {
    name: "a circle chat follow-up on a message filed after the follow-up was set",
    source: { partnerMemberId: null, chatMessageId: "m-8", postId: "post-2" },
    data: { followUpKind: "remindMe", circleId: "c-1", postId: null, messageId: "m-8" },
    facts: { ...EMPTY_ACTIVITY_FACTS, postId: Option.some("post-2") },
    subjectKey: "conversation:post-2",
  },
  {
    name: "a circle chat follow-up on an unfiled message",
    source: { partnerMemberId: null, chatMessageId: "m-9", postId: null },
    data: { followUpKind: "noReplyBy", circleId: "c-1", postId: null, messageId: "m-9" },
    facts: EMPTY_ACTIVITY_FACTS,
    subjectKey: "chatMessage:m-9",
  },
];

describe("followUpSubjectKey", () => {
  it.each(CASES)(
    "names the same Activity subject as the follow-up-due classifier for $name",
    ({ source, data, facts, subjectKey }) => {
      const classified = ACTIVITY_KINDS["follow-up-due"].classify({
        fields: decodeActivityDataFields(data),
        memberId: ME,
        facts,
      });

      expect(
        Option.map(classified, ({ subjectKind, subjectId }) =>
          activitySubjectKey(subjectKind, subjectId),
        ),
      ).toStrictEqual(Option.some(subjectKey));
      expect(followUpSubjectKey(source)).toStrictEqual(Option.some(subjectKey));
    },
  );

  it("has no subject when the follow-up points at nothing", () => {
    expect(
      followUpSubjectKey({ partnerMemberId: null, chatMessageId: null, postId: null }),
    ).toStrictEqual(Option.none());
  });
});
