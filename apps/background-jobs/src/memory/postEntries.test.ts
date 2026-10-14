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

const memberAuthor = (id: string) => ({
  id,
  kind: "member" as const,
  displayName: null,
  externalWorkspaceName: null,
  sourcePeer: null,
});

const externalAuthor = (peerKind: "reintersect" | "slack") => ({
  id: `external-${peerKind}`,
  kind: "external" as const,
  displayName: "Aaron Boodman",
  externalWorkspaceName: "Rocicorp",
  sourcePeer: { kind: peerKind, displayName: "Rocicorp peer" },
});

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
              saidAt: null,
              internal: false,
              repliesTo: null,
              author: memberAuthor(BRUNO_MEMBER_ID),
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
            author: memberAuthor(FABIA_MEMBER_ID),
          },
        });

        expect(Option.getOrThrow(entry).text).toContain(
          `> Quoting Fabia Becaus's post "${RETRO_TITLE}":`,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("post entries moved in from a DM", () => {
  const SAID_AT = new Date("2026-09-06T15:30:00.000Z");

  const movedReply = (saidAt: Date | null) =>
    replyEntry({
      attachments: [],
      links: [],
      event: {
        id: "post-entries-moved-event",
        sortPath: "0003",
        reply: {
          id: "post-entries-moved-reply",
          authorId: BRUNO_MEMBER_ID,
          content: { type: "doc", content: [paragraph("I'll send the contract by Friday.")] },
          createdAt: WRITTEN_AT,
          saidAt,
          internal: false,
          repliesTo: null,
          author: memberAuthor(BRUNO_MEMBER_ID),
        },
      },
      postId: DECISION_DEMO_POST_ID,
    });

  it.effect(
    "dates a moved copy by when it was said, not when it arrived",
    () =>
      Effect.gen(function* () {
        const moved = Option.getOrThrow(yield* movedReply(SAID_AT));
        const native = Option.getOrThrow(yield* movedReply(null));

        expect(moved.observedOn).toBe(SAID_AT.toISOString());
        expect(native.observedOn).toBe(WRITTEN_AT.toISOString());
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
              saidAt: null,
              internal: false,
              repliesTo: null,
              author: {
                id: CIRCLE_AGENT_ACTOR_ID,
                kind: "agent",
                displayName: null,
                externalWorkspaceName: null,
                sourcePeer: null,
              },
            },
          },
          postId: DECISION_DEMO_POST_ID,
        });

        expect(Option.isNone(entry)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("post entries by external authors", () => {
  it.effect(
    "attributes a Slack reply to its author and organisation without a member id",
    () =>
      Effect.gen(function* () {
        const entry = yield* replyEntry({
          attachments: [],
          links: [],
          event: {
            id: "post-entries-external-event",
            sortPath: "0002",
            reply: {
              id: "post-entries-external-reply",
              authorId: "external-slack",
              content: { type: "doc", content: [paragraph("We ship the sync fix on Friday.")] },
              createdAt: WRITTEN_AT,
              saidAt: null,
              internal: false,
              repliesTo: null,
              author: externalAuthor("slack"),
            },
          },
          postId: DECISION_DEMO_POST_ID,
        });
        const value = Option.getOrThrow(entry);

        expect(value.text).toBe(
          "Author: Aaron Boodman (Rocicorp, via Slack)\n\nWe ship the sync fix on Friday.",
        );
        expect(value.role).toBe("person");
        expect(value.authorMemberId).toBeNull();
        expect(value.identity.authorMemberId).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "attributes a post from a Reintersect peer to its workspace",
    () =>
      Effect.gen(function* () {
        const entry = yield* postEntry({
          attachments: [],
          links: [],
          post: {
            id: "post-entries-external-post",
            authorId: "external-reintersect",
            content: { type: "doc", content: [paragraph("Our API freeze starts Monday.")] },
            createdAt: WRITTEN_AT,
            title: { type: "doc", content: [paragraph("API freeze")] },
            author: externalAuthor("reintersect"),
          },
        });
        const value = Option.getOrThrow(entry);

        expect(value.text).toBe(
          "Author: Aaron Boodman (Rocicorp)\n\nAPI freeze\n\nOur API freeze starts Monday.",
        );
        expect(value.authorMemberId).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
