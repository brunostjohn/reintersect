import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { MAX_MENTION_RECIPIENTS } from "@reintersect/background-jobs";
import { getMentionNotificationRecipientIds } from "#mentions";

const contentWithMentions = (...memberIds: string[]): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: memberIds.map((id) => ({
        type: "mention",
        attrs: { id, itemType: "person", text: id },
      })),
    },
  ],
});

describe("mention notifications", () => {
  it("returns deduplicated creation-time recipients", () => {
    expect(
      getMentionNotificationRecipientIds(
        contentWithMentions("member-1"),
        contentWithMentions("member-1", "member-2"),
      ),
    ).toEqual(["member-1", "member-2"]);
  });

  it("caps notification fan-out", () => {
    const memberIds = Array.from(
      { length: MAX_MENTION_RECIPIENTS + 5 },
      (_, index) => `member-${index}`,
    );

    expect(getMentionNotificationRecipientIds(contentWithMentions(...memberIds))).toHaveLength(
      MAX_MENTION_RECIPIENTS,
    );
  });

  it("returns no recipients when content has no person mentions", () => {
    expect(
      getMentionNotificationRecipientIds({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
      }),
    ).toEqual([]);
  });
});
