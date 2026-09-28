import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_LAUNCH_RETRO_POST_ID, DECISION_DEMO_POST_ID } from "@reintersect/database";
import { ALL_HANDS_MENTION_VISUAL_COMMENT_ID } from "@reintersect/database/seedIds";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { BRUNO_MEMBER_ID, createAllDbsLayer, FABIA_MEMBER_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { postEntry, replyEntry } from "#memory/postEntries";

const RETRO_TITLE = "Launch retro: what we should keep for the next release";

const WRITTEN_AT = new Date("2026-09-13T09:00:00.000Z");

const testLayer = createAllDbsLayer({ seed: true });

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const quotedDoc = (kind: "post" | "reply", id: string): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "quote",
      attrs: {
        source: { kind, id },
        anchor: { exact: "copy freeze", prefix: "", suffix: "", start: 0 },
      },
      content: [paragraph("Freeze the copy a day earlier.")],
    },
    paragraph("Agreed, let's do that."),
  ],
});

describe("post entries with quotes", () => {
  it.effect(
    "attributes a reply's quote to its author and conversation",
    () =>
      Effect.gen(function* () {
        const entry = yield* replyEntry({
          attachments: [],
          links: [],
          event: {
            id: "post-entries-event",
            sortPath: "0001",
            reply: {
              id: "post-entries-reply",
              authorId: BRUNO_MEMBER_ID,
              content: quotedDoc("reply", ALL_HANDS_MENTION_VISUAL_COMMENT_ID),
              createdAt: WRITTEN_AT,
              author: { kind: "member", displayName: null },
            },
          },
          postId: DECISION_DEMO_POST_ID,
        });
        const { text } = Option.getOrThrow(entry);

        expect(text).toBe(
          `> Quoting Fabia Becaus's reply in "${RETRO_TITLE}":\n> \n> Freeze the copy a day earlier.\n\nAgreed, let's do that.`,
        );
        expect(text).not.toContain("Quoting a reply:");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "attributes a post's quote to the quoted post's author",
    () =>
      Effect.gen(function* () {
        const entry = yield* postEntry({
          attachments: [],
          links: [],
          post: {
            id: DECISION_DEMO_POST_ID,
            authorId: FABIA_MEMBER_ID,
            content: quotedDoc("post", ALL_HANDS_LAUNCH_RETRO_POST_ID),
            createdAt: WRITTEN_AT,
            title: { type: "doc", content: [paragraph("Copy freeze")] },
            author: { kind: "member", displayName: null },
          },
        });

        expect(Option.getOrThrow(entry).text).toContain(
          `> Quoting Fabia Becaus's post "${RETRO_TITLE}":`,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("post entries from the agent", () => {
  it.effect(
    "never turns an agent reply into a memory entry",
    () =>
      Effect.gen(function* () {
        const entry = yield* replyEntry({
          attachments: [],
          links: [],
          event: {
            id: "post-entries-agent-event",
            sortPath: "0002",
            reply: {
              id: "post-entries-agent-reply",
              authorId: CIRCLE_AGENT_ACTOR_ID,
              content: { type: "doc", content: [paragraph("The launch moved to Friday.")] },
              createdAt: WRITTEN_AT,
              author: { kind: "agent", displayName: null },
            },
          },
          postId: DECISION_DEMO_POST_ID,
        });

        expect(Option.isNone(entry)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
