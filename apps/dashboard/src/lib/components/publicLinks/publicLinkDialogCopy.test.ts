import type { PublicLinkFreshness, PublicLinkSource } from "@reintersect/effect/publicLinks";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import {
  dialogKindCopy,
  freshnessCopy,
  shapeConfirmCopy,
  storyRefusalCopy,
  updateConfirmCopy,
} from "./publicLinkDialogCopy";

const MESSAGE = {
  kind: "chatMessage",
  messageId: "message-1",
  teamId: "team-1",
  editedAt: null,
  unsupported: false,
} satisfies PublicLinkSource;

const CONVERSATION = {
  kind: "chatConversation",
  postId: "post-1",
  teamId: "team-1",
  messageCount: 12,
  cardRevision: 4,
  phaseChangedAt: 1000,
  currentDecisionId: null,
  unsupported: false,
} satisfies PublicLinkSource;

const POST = {
  kind: "post",
  postId: "post-1",
  teamId: "team-1",
  replyCount: 5,
  unsupported: false,
} satisfies PublicLinkSource;

const STORY = {
  kind: "story",
  storyId: "story-1",
  teamId: null,
  audience: "workspace",
  ownerMemberId: null,
  closed: false,
  docRevision: 14,
} satisfies PublicLinkSource;

const NO_CHOICES = { includeReplies: false, includePeople: false };

const TIME = "7 Oct, 15:04";

describe("dialogKindCopy", () => {
  it("names a message and says what its link shows", () => {
    expect(dialogKindCopy(MESSAGE, undefined)).toEqual({
      title: m.public_links_dialog_title_message(),
      onHint: m.public_links_dialog_on_hint_message(),
    });
  });

  it("says whether a conversation link shows every message or only the outcome", () => {
    expect(dialogKindCopy(CONVERSATION, undefined).onHint).toBe(
      m.public_links_dialog_on_hint_conversation(),
    );
    expect(dialogKindCopy(CONVERSATION, { ...NO_CHOICES, shape: "whole" }).onHint).toBe(
      m.public_links_dialog_on_hint_conversation(),
    );
    expect(dialogKindCopy(CONVERSATION, { ...NO_CHOICES, shape: "outcome" }).onHint).toBe(
      m.public_links_dialog_on_hint_outcome(),
    );
  });

  it("keeps a post's hint tied to its replies", () => {
    expect(dialogKindCopy(POST, { ...NO_CHOICES, includeReplies: true }).onHint).toBe(
      m.public_links_dialog_on_hint_post_replies(),
    );
    expect(dialogKindCopy(POST, NO_CHOICES).onHint).toBe(m.public_links_dialog_on_hint_post());
  });

  it("names a story and says its link leaves out the private sections", () => {
    expect(dialogKindCopy(STORY, NO_CHOICES)).toEqual({
      title: m.public_links_dialog_title_story(),
      onHint: m.public_links_dialog_on_hint_story(),
    });
  });
});

describe("freshnessCopy", () => {
  it("says what changed since the snapshot, or only when it was taken", () => {
    const line = (freshness: PublicLinkFreshness | null) =>
      freshnessCopy({ freshness, kind: "chatConversation", time: TIME });

    expect(line(null)).toBe(m.public_links_dialog_as_of({ time: TIME }));
    expect(line({ tag: "asOf" })).toBe(m.public_links_dialog_as_of({ time: TIME }));
    expect(line({ tag: "newMessages", count: 3 })).toBe(
      m.public_links_dialog_new_messages({ count: 3, time: TIME }),
    );
    expect(line({ tag: "movedOn" })).toBe(m.public_links_dialog_moved_on({ time: TIME }));
    expect(line({ tag: "edited" })).toBe(m.public_links_dialog_edited({ time: TIME }));
  });

  it("says a story has changed rather than that a conversation moved on", () => {
    expect(freshnessCopy({ freshness: { tag: "movedOn" }, kind: "story", time: TIME })).toBe(
      m.public_links_dialog_story_moved_on({ time: TIME }),
    );
    expect(freshnessCopy({ freshness: { tag: "asOf" }, kind: "story", time: TIME })).toBe(
      m.public_links_dialog_as_of({ time: TIME }),
    );
  });
});

describe("storyRefusalCopy", () => {
  it("says why each kind of story can't be shared, naming the agent for a chat", () => {
    expect(storyRefusalCopy("pair_story", "clanker")).toBe(m.public_links_refused_pair_story());
    expect(storyRefusalCopy("not_owner", "clanker")).toBe(
      m.public_links_refused_story_owner({ noun: "clanker" }),
    );
    expect(storyRefusalCopy("story_closed", "clanker")).toBe(m.public_links_refused_story_closed());
    expect(storyRefusalCopy("external_circle", "clanker")).toBe(
      m.public_links_refused_story_external(),
    );
  });
});

describe("shapeConfirmCopy", () => {
  it("says how many messages the whole conversation makes public, whoever wrote them", () => {
    expect(shapeConfirmCopy({ shape: "whole", messageCount: 12 })).toBe(
      m.public_links_confirm_shape_whole_count({ count: 12 }),
    );
    expect(shapeConfirmCopy({ shape: "whole", messageCount: 0 })).toBe(
      m.public_links_confirm_shape_whole(),
    );
  });

  it("names the outcome without a count", () => {
    expect(shapeConfirmCopy({ shape: "outcome", messageCount: 12 })).toBe(
      m.public_links_confirm_shape_outcome(),
    );
  });
});

describe("updateConfirmCopy", () => {
  it("counts the new messages a whole conversation update makes public", () => {
    expect(
      updateConfirmCopy({
        source: CONVERSATION,
        sharedShape: "whole",
        freshness: { tag: "newMessages", count: 5 },
      }),
    ).toBe(m.public_links_confirm_update_whole_count({ count: 5 }));
    expect(
      updateConfirmCopy({ source: CONVERSATION, sharedShape: "whole", freshness: { tag: "asOf" } }),
    ).toBe(m.public_links_confirm_update_whole());
  });

  it("keeps the plain confirm for an outcome link and other kinds", () => {
    expect(
      updateConfirmCopy({ source: CONVERSATION, sharedShape: "outcome", freshness: null }),
    ).toBe(m.public_links_confirm_update());
    expect(updateConfirmCopy({ source: POST, sharedShape: "whole", freshness: null })).toBe(
      m.public_links_confirm_update(),
    );
    expect(
      updateConfirmCopy({ source: STORY, sharedShape: "whole", freshness: { tag: "movedOn" } }),
    ).toBe(m.public_links_confirm_update());
  });
});
