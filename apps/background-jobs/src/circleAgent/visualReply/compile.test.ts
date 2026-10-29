import type { JSONContent } from "@tiptap/core";
import type { VisualReplyAudience } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { callQuoteTurns, INTEGRATION_BLOCK, QUOTE_NODE_TYPE } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { compileReplyMarkdown, compileVisualReply } from "./compile.ts";

const READER = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const audienceIn = (allowedCircleIds: ReadonlyArray<string>): VisualReplyAudience => ({
  reader: READER,
  scope: Audience.Circle({
    circleId: ALL_HANDS_TEAM_ID,
    allowedCircleIds,
    sourcePostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    sourceReplyId: Option.none(),
  }),
});

const ALL_HANDS = audienceIn([ALL_HANDS_TEAM_ID]);

const RETRO_URL = `https://app.reintersect.com/circles/all-hands/conversation/${ALL_HANDS_LAUNCH_RETRO_POST_ID}`;

const STATS = (summary: string) =>
  `<Stats summary="${summary}"><Stat label="Open" value={3} /><Stat label="Closed" value={9} /></Stats>`;

const compile = (markdown: string, audience = ALL_HANDS) =>
  compileVisualReply({ markdown, audience, roster: [], organizationId: REINTERSECT_ORG_ID });

const nodesOfType = (document: JSONContent, type: string) =>
  Array.filter(document.content ?? [], (node) => node.type === type);

const textOf = (node: JSONContent): string =>
  node.type === "text" ? (node.text ?? "") : Array.join(Array.map(node.content ?? [], textOf), "");

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const DbLayer = createAllDbsLayer({ seed: true });

describe("compileVisualReply cards", () => {
  it.effect(
    "turns a readable conversation into a reference block card",
    () =>
      Effect.gen(function* () {
        const { document } = yield* compile(
          `This is where we agreed it.\n\n<Card href="${RETRO_URL}" />`,
        );

        expect(nodesOfType(document, "referenceBlock")).toEqual([
          {
            type: "referenceBlock",
            attrs: {
              provider: "reintersect",
              identifier: `post:${ALL_HANDS_LAUNCH_RETRO_POST_ID}`,
              url: RETRO_URL,
              title: null,
            },
          },
        ]);
        expect(textOf(document.content?.[0] ?? {})).toBe("This is where we agreed it.");
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves a permalink the audience can't read as a normal link",
    () =>
      Effect.gen(function* () {
        const { document } = yield* compile(
          `See this.\n\n<Card href="${RETRO_URL}" />`,
          audienceIn([BRUNO_TEAM_ID]),
        );

        expect(nodesOfType(document, "referenceBlock")).toEqual([]);
        expect(JSON.stringify(document)).toContain(ALL_HANDS_LAUNCH_RETRO_POST_ID);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "never cards a story, which a circle audience can't be shown to read",
    () =>
      Effect.gen(function* () {
        const storyUrl = "https://app.reintersect.com/stories/story-visual-reply";
        const { document } = yield* compile(`See the story.\n\n<Card href="${storyUrl}" />`);

        expect(nodesOfType(document, "referenceBlock")).toEqual([]);
        expect(JSON.stringify(document)).toContain(storyUrl);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps at most three cards and links the rest",
    () =>
      Effect.gen(function* () {
        const card = `<Card href="${RETRO_URL}" />`;
        const { document } = yield* compile(`Four times.\n\n${card}${card}${card}${card}`);

        expect(nodesOfType(document, "referenceBlock")).toHaveLength(3);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );
});

describe("compileVisualReply quotes", () => {
  it.effect(
    "quotes a call from the stored transcript, never the model's words",
    () =>
      Effect.gen(function* () {
        const callId = createId();

        yield* seedCall({ callId });
        const session = yield* seedListenSession({
          callId,
          startedAt: new Date("2026-09-22T10:00:00.000Z"),
        });
        yield* seedSegments({
          callId,
          listenSessionId: session.id,
          transcriptVersion: 0,
          participantId: `${callId}-member`,
          trackSid: "track_1",
          lines: [
            { startMs: 1000, endMs: 2000, text: "We ship on Friday." },
            { startMs: 2100, endMs: 3000, text: "Search goes first." },
          ],
        });

        const { document } = yield* compile(
          `Bruno set the date.\n\n<Quote call="${callId}" segments="s0-s1">We ship on Monday.</Quote>`,
        );
        const [quote] = nodesOfType(document, QUOTE_NODE_TYPE);
        const turns = Option.getOrThrow(callQuoteTurns(quote ?? {}));

        expect(quote?.attrs?.source).toMatchObject({
          kind: "call",
          id: callId,
          postId: `${callId}-post`,
          fromSeq: 0,
          toSeq: 1,
          startMs: 1000,
        });
        expect(Array.map(turns, ({ text }) => text)).toEqual([
          "We ship on Friday. Search goes first.",
        ]);
        expect(JSON.stringify(document)).not.toContain("Monday");
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "names a guessed voice as probably that person and an unnamed one by its number",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* seedCall({ callId });

        const person = yield* db.person.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "external",
            name: "Priya Patel",
            normalizedName: "priya patel",
          },
          select: { id: true },
        });
        const voice = (index: number, resolution: "auto" | "unknown") => ({
          id: `${callId}-voice-${index}`,
          callId,
          kind: "voice" as const,
          identity: `voice:${callId}:${index}`,
          deviceParticipantId: `${callId}-member`,
          voiceIndex: index,
          voiceResolution: resolution,
          personId: resolution === "auto" ? person.id : null,
        });

        yield* db.callParticipant.createMany({ data: [voice(0, "auto"), voice(1, "unknown")] });

        const session = yield* seedListenSession({
          callId,
          startedAt: new Date("2026-09-22T10:00:00.000Z"),
        });
        const spoken = (participantId: string, startMs: number, text: string) =>
          seedSegments({
            callId,
            listenSessionId: session.id,
            transcriptVersion: 0,
            participantId,
            trackSid: "track_room",
            lines: [{ startMs, endMs: startMs + 900, text }],
          });

        yield* spoken(`${callId}-voice-0`, 1000, "Pricing goes out Monday.");
        yield* spoken(`${callId}-voice-1`, 2000, "I'll check the numbers.");

        const { document } = yield* compile(
          `Priya set the date.\n\n<Quote call="${callId}" segments="s0-s1" />`,
        );
        const [quote] = nodesOfType(document, QUOTE_NODE_TYPE);
        const turns = Option.getOrThrow(callQuoteTurns(quote ?? {}));

        expect(Array.map(turns, ({ name }) => name)).toEqual(["Priya Patel (probably)", "Voice 2"]);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "drops a quote it can't load and keeps the surrounding prose",
    () =>
      Effect.gen(function* () {
        const { document } = yield* compile(
          `Before.\n\n<Quote call="missing" segment="s1" />\n\nAfter.`,
        );

        expect(nodesOfType(document, QUOTE_NODE_TYPE)).toEqual([]);
        expect(Array.map(document.content ?? [], textOf)).toEqual(["Before.", "After."]);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "quotes a readable message from its stored content",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const commentId = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            authorId: BRUNO_MEMBER_ID,
            content: doc("Keep the staged rollout."),
          },
        });

        const readable = yield* compile(`Bruno said it.\n\n<Quote message="${commentId}" />`);
        const hidden = yield* compile(
          `Bruno said it.\n\n<Quote message="${commentId}" />`,
          audienceIn([BRUNO_TEAM_ID]),
        );
        const [quote] = nodesOfType(readable.document, QUOTE_NODE_TYPE);

        expect(quote?.attrs?.source).toEqual({ kind: "reply", id: commentId });
        expect(textOf(quote ?? {})).toBe("Keep the staged rollout.");
        expect(nodesOfType(hidden.document, QUOTE_NODE_TYPE)).toEqual([]);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );
});

describe("compileVisualReply blocks", () => {
  it.effect(
    "places two valid blocks and projects the third as text",
    () =>
      Effect.gen(function* () {
        const { document, pendingBlocks } = yield* compile(
          `Three sets of numbers.\n\n${STATS("First")}\n\n${STATS("Second")}\n\n${STATS("Third")}`,
        );
        const placed = nodesOfType(document, INTEGRATION_BLOCK);

        expect(pendingBlocks).toHaveLength(2);
        expect(Array.map(placed, ({ attrs }) => attrs?.blockId)).toEqual(
          Array.map(pendingBlocks, ({ blockId }) => blockId),
        );
        expect(placed[0]?.attrs).toMatchObject({
          appId: `reintersect-system-${REINTERSECT_ORG_ID}`,
          blockType: "stats",
          title: "Key numbers",
          summary: "First",
        });
        expect(textOf(document.content?.at(-1) ?? {})).toContain("Open: 3");
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "projects an invalid block in place instead of dropping it",
    () =>
      Effect.gen(function* () {
        const { document, pendingBlocks } = yield* compile(
          'Here is the state.\n\n<Stats><Stat label="Open" value={3} /></Stats>\n\nThat is all.',
        );

        expect(pendingBlocks).toEqual([]);
        expect(Array.map(document.content ?? [], textOf)).toEqual([
          "Here is the state.",
          "Open: 3",
          "That is all.",
        ]);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );
});

describe("compileReplyMarkdown without an audience", () => {
  it.effect(
    "keeps cards as links, drops quotes and projects blocks",
    () =>
      Effect.gen(function* () {
        const { document, pendingBlocks } = yield* compileReplyMarkdown({
          markdown: `Here.\n\n<Card href="${RETRO_URL}" />\n\n<Quote message="anything" />\n\n${STATS("Numbers")}`,
          room: { usableEmoji: [], roster: [], askerMemberId: "" },
          scope: Option.none(),
        });

        expect(pendingBlocks).toEqual([]);
        expect(nodesOfType(document, "referenceBlock")).toEqual([]);
        expect(nodesOfType(document, QUOTE_NODE_TYPE)).toEqual([]);
        expect(nodesOfType(document, INTEGRATION_BLOCK)).toEqual([]);
        expect(JSON.stringify(document)).toContain("Open: 3");
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );
});
