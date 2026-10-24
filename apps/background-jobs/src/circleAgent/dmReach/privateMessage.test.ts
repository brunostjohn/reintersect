import type { JSONContent } from "@tiptap/core";
import type { VisualReplyRoom } from "#circleAgent/visualReply/index";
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
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { privateReplyMessage } from "./privateMessage.ts";

const READER = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const roomIn = (allowedCircleIds: ReadonlyArray<string>): VisualReplyRoom => ({
  usableEmoji: [],
  roster: [{ memberId: "member_theo", name: "Theo" }],
  askerMemberId: BRUNO_MEMBER_ID,
  audience: Audience.Circle({
    circleId: ALL_HANDS_TEAM_ID,
    allowedCircleIds,
    sourcePostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    sourceReplyId: Option.none(),
  }),
  visuals: {
    organizationId: REINTERSECT_ORG_ID,
    circleId: ALL_HANDS_TEAM_ID,
    postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    reader: READER,
    creatorMemberId: Option.some(BRUNO_MEMBER_ID),
  },
});

const ROOM = roomIn([ALL_HANDS_TEAM_ID]);

const RETRO_URL = `https://app.reintersect.com/circles/all-hands/conversation/${ALL_HANDS_LAUNCH_RETRO_POST_ID}`;

const AGENT_ONLY_TAG = /<AppBlock|<Reference|<Quote[ >]|<AgentBlock/u;

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface MessageOptions {
  readonly footer?: ReadonlyArray<JSONContent>;
  readonly room?: VisualReplyRoom;
}

const message = (markdown: string, { footer = [], room = ROOM }: MessageOptions = {}) =>
  privateReplyMessage({ markdown, footer, room, timeZone: "Europe/Dublin" });

const expectNoAgentOnlyTags = (text: string) => expect(text).not.toMatch(AGENT_ONLY_TAG);

const EM_DASH = String.fromCodePoint(0x20_14);

const unusedDatabase = Layer.succeed(PrismaService, {} as never);

const DbLayer = createAllDbsLayer({ seed: true });

describe("privateReplyMessage prose", () => {
  it.effect("keeps roster mentions as chips and names everyone else", () =>
    Effect.gen(function* () {
      const text = yield* message(
        `<Mention type="person" id="member_theo" label="Theo" /> owns it, <Mention type="person" id="${BRUNO_MEMBER_ID}" label="Bruno" /> asked and <Mention type="person" id="member_lena" label="Lena" /> agreed.`,
      );

      expect(text).toBe(
        '<Mention type="person" id="member_theo" /> owns it, Bruno asked and Lena agreed.',
      );
    }).pipe(Effect.provide(unusedDatabase)),
  );

  it.effect("shows an image the agent named in the agent chat image form", () =>
    Effect.gen(function* () {
      const text = yield* message(
        'Here is the whiteboard.\n\n<Image assetId="asset_board" title="whiteboard.png" />',
      );

      expect(text).toBe(
        'Here is the whiteboard.\n\n<Image assetId="asset_board" title="whiteboard.png" alt="whiteboard.png" />',
      );
    }).pipe(Effect.provide(unusedDatabase)),
  );

  it.effect("drops tags agent chat can't render but keeps their words", () =>
    Effect.gen(function* () {
      const text = yield* message(
        'Before.\n\n<AppBlock id="block_1" stale="true">Ship web: yes</AppBlock>\n\n<Reference kind="post" title="Pricing" /> after.',
      );

      expectNoAgentOnlyTags(text);
      expect(text).toContain("Ship web: yes");
      expect(text).toContain("after.");
    }).pipe(Effect.provide(unusedDatabase)),
  );

  it.effect("leaves code untouched and scrubs dashes from prose", () =>
    Effect.gen(function* () {
      const text = yield* message(
        `It shipped ${EM_DASH} finally.\n\n\`\`\`\npnpm test -- <Card href="x" />\n\`\`\``,
      );

      expect(text).toBe('It shipped, finally.\n\n```\npnpm test -- <Card href="x" />\n```');
    }).pipe(Effect.provide(unusedDatabase)),
  );

  it.effect("renders Block UI tags as agent chat components", () =>
    Effect.gen(function* () {
      const text = yield* message(
        'Errors fell.\n\n<Chart type="bar" title="Errors" summary="They fell."><Series name="Errors"><Point label="Mon" value={4} /></Series></Chart>',
      );

      expect(text).toBe(
        [
          "Errors fell.",
          "",
          '<Chart kind="bar" title="Errors">',
          '<Point label="Mon" value={4} />',
          "</Chart>",
        ].join("\n"),
      );
    }).pipe(Effect.provide(unusedDatabase)),
  );
});

describe("privateReplyMessage footer", () => {
  it.effect("writes the run block as a conversation chip and an app block as its text", () =>
    Effect.gen(function* () {
      const text = yield* message("Started it.", {
        footer: [
          { type: "agentBlock", attrs: { kind: "run", id: "run_1" } },
          {
            type: "integrationBlock",
            attrs: {
              blockId: "block_1",
              appId: "app_1",
              blockType: "poll",
              title: "Go or no go",
              summary: "Ship web on Friday?",
            },
          },
          {
            type: "referenceBlock",
            attrs: {
              provider: "reintersect",
              identifier: `post:${ALL_HANDS_LAUNCH_RETRO_POST_ID}`,
              url: RETRO_URL,
              title: "Launch retro",
            },
          },
        ],
      });

      expectNoAgentOnlyTags(text);
      expect(text).toBe(
        [
          "Started it.",
          '<Mention type="conversation" id="run_1" />',
          "Go or no go\n\nShip web on Friday?",
          `[Launch retro](${RETRO_URL})`,
        ].join("\n\n"),
      );
    }).pipe(Effect.provide(unusedDatabase)),
  );
});

describe("privateReplyMessage cards and quotes", () => {
  it.effect(
    "links readable cards and leaves an unreadable one as its permalink",
    () =>
      Effect.gen(function* () {
        const callId = createId();

        yield* seedCall({ callId });

        const callUrl = `https://app.reintersect.com/circles/all-hands/conversation/${callId}-post/call/${callId}`;
        const markdown = `Here.\n\n<Card href="${RETRO_URL}" />\n\n<Card href="${callUrl}" />`;
        const readable = yield* message(markdown);
        const hidden = yield* message(markdown, { room: roomIn([BRUNO_TEAM_ID]) });

        expectNoAgentOnlyTags(readable);
        expect(readable).toContain(
          `<Mention type="conversation" id="${ALL_HANDS_LAUNCH_RETRO_POST_ID}" />`,
        );
        expect(readable).toMatch(new RegExp(`^\\[[^\\]]+\\]\\(\\S*${callId}\\)$`, "m"));
        expect(hidden).not.toContain("<Mention");
        expect(hidden).toContain(RETRO_URL);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "quotes a call from the stored transcript with the speaker and time",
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

        const text = yield* message(
          `Bruno set the date.\n\n<Quote call="${callId}" segments="s0-s1">We ship on Monday.</Quote>`,
        );

        expectNoAgentOnlyTags(text);
        expect(text).toMatch(/^> \*\*.+\*\* \(.+\): We ship on Friday\. Search goes first\.$/m);
        expect(text).not.toContain("Monday");
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );

  it.effect(
    "quotes a readable message from its stored words and drops one it can't read",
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

        const markdown = `Bruno said it.\n\n<Quote message="${commentId}">Ship it all at once.</Quote>`;
        const readable = yield* message(markdown);
        const hidden = yield* message(markdown, { room: roomIn([BRUNO_TEAM_ID]) });

        expectNoAgentOnlyTags(readable);
        expect(readable).toMatch(/^> \*\*.+\*\* \(.+\): Keep the staged rollout\.$/m);
        expect(readable).not.toContain("all at once");
        expect(hidden).toBe("Bruno said it.");
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 30_000 },
  );
});
