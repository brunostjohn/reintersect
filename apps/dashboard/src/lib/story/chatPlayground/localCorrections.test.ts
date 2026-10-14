import type { FakeStreamRow, FixturePerson } from "./chatRowFixtures";
import type { MutationScope } from "./localCorrections";
import { describe, expect, it } from "vitest";
import { citedRow, entryIdOf, messageEntry, messageSource, postIdOf } from "./chatRowFixtures";
import {
  dismissProactive,
  mergeConversations,
  moveMessages,
  renameConversation,
  splitConversation,
  startConversation,
  unmergeConversation,
} from "./localCorrections";
import { mergedInto, NO_LOCAL_EDITS } from "./placement";

const KAI: FixturePerson = { id: "kai", name: "Kai", kind: "member" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");
const SCRIPT_ID = "launch-week-tangle";

interface EntryOptions {
  readonly id: string;
  readonly offset: number;
  readonly conversation: string;
  readonly replyTo?: string;
}

const scripted = (id: string) => `${SCRIPT_ID}.${id}`;

const entry = ({ id, offset, conversation, replyTo }: EntryOptions): FakeStreamRow =>
  messageEntry(
    entryIdOf(AT + offset, scripted(id)),
    messageSource({
      id: scripted(id),
      person: KAI,
      text: id,
      createdAt: AT + offset,
      postId: postIdOf(conversation),
      filing: "machine",
      replyTo:
        replyTo === undefined
          ? undefined
          : citedRow({ id: scripted(replyTo), person: KAI, text: replyTo, createdAt: AT }),
    }),
  );

const STREAM = [
  entry({ id: "m1", offset: 1000, conversation: "hero-copy" }),
  entry({ id: "m2", offset: 2000, conversation: "hero-copy" }),
  entry({ id: "m3", offset: 3000, conversation: "hero-copy" }),
];

const scope = (local = NO_LOCAL_EDITS): MutationScope => ({
  local,
  atMs: 5000,
  viewer: "theo",
  scriptId: SCRIPT_ID,
  stream: STREAM,
});

describe("local corrections", () => {
  it("moves scripted messages and moves them back", () => {
    const moved = moveMessages(scope(), {
      messageIds: [scripted("m2")],
      toPostId: postIdOf("team-price"),
    });
    const back = moveMessages(scope(moved), {
      messageIds: [scripted("m2")],
      toPostId: postIdOf("hero-copy"),
    });

    expect(moved.moves.get("m2")).toBe("team-price");
    expect(back.moves.get("m2")).toBe("hero-copy");
  });

  it("starts a conversation whose post id round-trips", () => {
    const started = startConversation(scope(), { messageId: scripted("m1"), postId: "cuidnew" });
    const conversation = started.moves.get("m1");

    expect(conversation).toBeDefined();
    expect(postIdOf(conversation ?? "")).toBe("cuidnew");
  });

  it("starts a conversation from a filed message and takes its thread along", () => {
    const threaded: MutationScope = {
      ...scope(),
      stream: [
        ...STREAM,
        entry({ id: "r1", offset: 4000, conversation: "hero-copy", replyTo: "m1" }),
        entry({ id: "r2", offset: 4500, conversation: "team-price", replyTo: "m1" }),
      ],
    };
    const started = startConversation(threaded, {
      messageId: scripted("m1"),
      postId: "cuidthread",
    });

    expect(postIdOf(started.moves.get("m1") ?? "")).toBe("cuidthread");
    expect(postIdOf(started.moves.get("r1") ?? "")).toBe("cuidthread");
    expect(started.moves.has("r2")).toBe(false);
    expect(started.moves.has("m2")).toBe(false);
  });

  it("splits from a message onwards and names the new conversation", () => {
    const split = splitConversation(scope(), {
      postId: postIdOf("hero-copy"),
      fromMessageId: scripted("m2"),
      newPostId: "cuidsplit",
      title: "Subhead wording",
    });

    expect(split.moves.has("m1")).toBe(false);
    expect(postIdOf(split.moves.get("m2") ?? "")).toBe("cuidsplit");
    expect(postIdOf(split.moves.get("m3") ?? "")).toBe("cuidsplit");
    expect([...split.renames.values()]).toStrictEqual(["Subhead wording"]);
  });

  it("merges, resolves chains and unmerges", () => {
    const merged = mergeConversations(scope(), {
      sourcePostId: postIdOf("demo-cut"),
      targetPostId: postIdOf("hero-copy"),
    });
    const chained = mergeConversations(scope(merged), {
      sourcePostId: postIdOf("hero-copy"),
      targetPostId: postIdOf("launch-slot"),
    });
    const unmerged = unmergeConversation(scope(chained), {
      postId: postIdOf("hero-copy"),
      messageIds: [scripted("m1"), scripted("m2")],
    });

    expect(mergedInto(chained.merges, "demo-cut")).toBe("launch-slot");
    expect(mergedInto(unmerged.merges, "demo-cut")).toBe("hero-copy");
    expect(mergedInto(unmerged.merges, "hero-copy")).toBe("hero-copy");
    expect(unmerged.moves.get("m1")).toBe("hero-copy");
    expect(unmerged.moves.get("m2")).toBe("hero-copy");
    expect(unmerged.moves.has("m3")).toBe(false);
  });

  it("drops a reverse merge so undo never cycles", () => {
    const merged = mergeConversations(scope(), {
      sourcePostId: "cuidsplit",
      targetPostId: postIdOf("hero-copy"),
    });
    const undone = mergeConversations(scope(merged), {
      sourcePostId: postIdOf("hero-copy"),
      targetPostId: "cuidsplit",
    });

    expect([...undone.merges.entries()]).toHaveLength(1);
  });

  it("renames and records proactive feedback and dismissal", () => {
    const renamed = renameConversation(scope(), {
      postId: postIdOf("hero-copy"),
      title: "Hero copy",
    });
    const dismissed = dismissProactive(scope(renamed), { proactiveId: "p-1" });
    const rated = dismissProactive(scope(dismissed), {
      proactiveId: "p-1",
      feedback: "helpful",
      dismiss: false,
    });
    const feedbackOnly = dismissProactive(scope(rated), {
      proactiveId: "p-2",
      feedback: "helpful",
      dismiss: false,
    });

    expect(renamed.renames.get("hero-copy")).toBe("Hero copy");
    expect(rated.proactive.get("p-1")).toStrictEqual({ dismissedAt: 5000, feedback: "helpful" });
    expect(feedbackOnly.proactive.get("p-2")).toStrictEqual({
      dismissedAt: null,
      feedback: "helpful",
    });
  });
});
