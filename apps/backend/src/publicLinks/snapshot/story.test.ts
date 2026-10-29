import type { UngatedStoryRead } from "#mutations/server/stories/testFixtures";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Composio } from "@reintersect/effect/services";
import { seedConversation } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer } from "effect";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase, seedPost } from "#connect/viewTestFixtures";
import { storyPassagesTest } from "#mutations/server/stories/testFixtures";
import {
  STORY_CANARY,
  STORY_PERSON_ORIGIN,
  STORY_WRITER_ORIGIN,
  seedShareStory,
  storyCitation,
  storyParagraph,
  storyRead,
  storyReadBlock,
  storyText,
} from "#publicLinks/storyLinkFixtures";
import { honourStoryDeletes } from "#publicLinks/storyLiveRefs";
import { createPublicLinksTestLayer } from "#publicLinks/testFixtures";
import { seedCall } from "#routes/calls/callTestFixtures";
import { seedChatMessage } from "./chatTestFixtures";
import { buildStorySnapshot } from "./story";

const TOKEN = "s".repeat(43);

const TestLayer = Layer.mergeAll(
  createPublicLinksTestLayer(),
  KeyValueStore.layerMemory,
  Layer.succeed(Composio, {} as unknown as Composio),
);

const PRIVATE_GATE = "circle:private-team";

interface StoryDocOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
}

const storyDoc = ({ teamId, messageIds }: StoryDocOptions) =>
  storyRead(
    [
      { type: "storyTitle", attrs: { emoji: "📱" }, content: [storyText("Mobile app")] },
      storyParagraph(
        "now-1",
        storyText("The beta ships on Thursday.", [storyCitation(messageIds[0] ?? "")]),
        storyText(` ${STORY_CANARY} mark`, [{ type: "gate", attrs: { gate: PRIVATE_GATE } }]),
      ),
      {
        type: "privateSection",
        attrs: { blockId: "private-1", gate: PRIVATE_GATE },
        content: [storyParagraph("private-2", storyText(`${STORY_CANARY} section`))],
      },
      {
        type: "messageRun",
        attrs: { blockId: "run-1", source: { kind: "circle", teamId }, messageIds },
      },
      storyParagraph("history-1", storyText("Started in June.")),
    ],
    [
      storyReadBlock({ blockId: "now-1", region: "now", origin: STORY_WRITER_ORIGIN }),
      storyReadBlock({ blockId: "run-1", region: "body", origin: STORY_WRITER_ORIGIN }),
      storyReadBlock({ blockId: "history-1", region: "history", origin: STORY_PERSON_ORIGIN }),
    ],
  );

const snapshotOf = (storyId: string, reads: ReadonlyArray<UngatedStoryRead>) =>
  buildStorySnapshot({ link: { organizationId: REINTERSECT_ORG_ID, storyId }, token: TOKEN }).pipe(
    Effect.provide(storyPassagesTest([], reads)),
  );

const refused = (reason: PublicLinkNotShareableError["reason"]) =>
  Exit.fail(new PublicLinkNotShareableError({ reason }));

const seedAgentEvent = Effect.fn("test.seedAgentEvent")(function* (conversationId: string) {
  const db = yield* PrismaService;

  const message = yield* db.memberAgentConversationUserMessage.create({
    data: {
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Draft the launch post" }] },
        ],
      },
    },
  });
  const eventId = createId();

  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, userMessageId: message.id },
  });

  return eventId;
});

describe("buildStorySnapshot", () => {
  it.scoped(
    "freezes the story without a gated byte, with runs of visible messages and covered faces",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const shown = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(0),
        text: "Thursday works",
      });
      const internal = yield* seedChatMessage({
        teamId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: `${STORY_CANARY} internal`,
        internal: true,
      });
      const story = yield* seedShareStory({
        audienceKind: "circle",
        audienceTeamId: teamId,
        phase: "doing",
        whereStands: "The beta ships on Thursday.",
        whereStandsSources: [{ kind: "chatMessage", id: shown }],
        participantMemberIds: [FABIA_MEMBER_ID, BRUNO_MEMBER_ID],
        state: { create: { docRevision: 11 } },
      });

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

      const { payload, docRevision, title } = yield* snapshotOf(story.id, [
        { storyId: story.id, read: storyDoc({ teamId, messageIds: [shown, internal] }) },
      ]);

      expect(JSON.stringify(payload)).not.toContain(STORY_CANARY);
      expect({ docRevision, title }).toStrictEqual({ docRevision: 11, title: "Mobile app" });
      expect(payload.masthead).toMatchObject({
        emoji: "📱",
        title: "Mobile app",
        phase: "doing",
        whereStands: "The beta ships on Thursday.",
        people: [{ name: expect.any(String) }],
      });
      expect(Array.map(payload.blocks, ({ _tag, id, region }) => [_tag, id, region])).toStrictEqual(
        [
          ["prose", "now-1", "now"],
          ["messageRun", "run-1", "body"],
          ["prose", "history-1", "history"],
        ],
      );
      expect(payload.blocks[0]).toMatchObject({
        machine: true,
        content: {
          content: [
            {
              content: [
                {
                  marks: [
                    {
                      type: "storyCite",
                      attrs: { keys: [`chatMessage:${shown}`], machine: true },
                    },
                  ],
                },
              ],
            },
          ],
        },
      });
      expect(payload.blocks[1]).toMatchObject({
        circle: { name: "Launch partners", emoji: "🤝" },
        messages: [{ id: shown, fileIds: [] }],
      });
      expect(payload.blocks[2]).toMatchObject({ machine: false });
      expect(payload.mastheadCites).toStrictEqual([{ kind: "chatMessage", id: shown }]);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "freezes a story image into the file resources and drops it once the file is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const story = yield* seedShareStory();
      const file = yield* db.fileUpload.create({
        data: {
          id: createId(),
          fileName: "plan.png",
          mimeType: "image/png",
          fileSize: 2048,
          width: 800,
          memberId: BRUNO_MEMBER_ID,
          bucket: "aphrodite",
          objectUrl: `test/files/${createId()}`,
          status: "Uploaded",
        },
      });
      const read = storyRead(
        [
          storyParagraph("media-1", storyText("The plan:")),
          { type: "image", attrs: { blockId: "image-1", id: file.id } },
        ],
        [storyReadBlock({ blockId: "image-1", region: "body", origin: STORY_PERSON_ORIGIN })],
      );

      const { payload } = yield* snapshotOf(story.id, [{ storyId: story.id, read }]);

      expect(payload.resources.files[file.id]).toMatchObject({
        kind: "image",
        name: "plan.png",
        url: `/public-links/${TOKEN}/files/${file.id}`,
      });
      expect(Array.map(payload.blocks, ({ id }) => id)).toStrictEqual(["media-1", "image-1"]);

      yield* db.fileUpload.update({ where: { id: file.id }, data: { status: "Deleted" } });

      const later = yield* honourStoryDeletes({
        payload,
        organizationId: REINTERSECT_ORG_ID,
        story,
      });

      expect(Array.map(later.blocks, ({ id }) => id)).toStrictEqual(["media-1"]);
      expect(later.resources.files).toStrictEqual({});
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "shows an agent chat run while the chat is shared to the story's circle and drops it once unshared",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const conversationId = yield* seedConversation({
        memberId: BRUNO_MEMBER_ID,
        lastMessageAt: minutesAfterBase(0),
      });
      const share = yield* db.sharedCircleToMemberAgentConversation.create({
        data: { teamId, conversationId, permission: "read" },
      });
      const eventId = yield* seedAgentEvent(conversationId);
      const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
      const read = storyRead(
        [
          {
            type: "messageRun",
            attrs: {
              blockId: "agent-run",
              source: { kind: "agentChat", conversationId },
              messageIds: [eventId],
            },
          },
        ],
        [storyReadBlock({ blockId: "agent-run", region: "body", origin: STORY_WRITER_ORIGIN })],
      );

      const { payload } = yield* snapshotOf(story.id, [{ storyId: story.id, read }]);

      expect(payload.blocks).toMatchObject([
        {
          _tag: "agentRun",
          id: "agent-run",
          agent: { seed: conversationId },
          turns: [{ _tag: "user", id: eventId }],
        },
      ]);

      yield* db.sharedCircleToMemberAgentConversation.delete({ where: { id: share.id } });

      const unshared = yield* honourStoryDeletes({
        payload,
        organizationId: REINTERSECT_ORG_ID,
        story,
      });

      expect(unshared.blocks).toStrictEqual([]);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "freezes a call quote as the quoted line and who said it, with no media URL anywhere",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const call = yield* seedCall({ callId: createId(), status: "ended", teamId });
      const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
      const read = storyRead(
        [
          storyParagraph("intro-1", storyText("On the call:")),
          {
            type: "quote",
            attrs: {
              blockId: "quote-1",
              source: {
                kind: "call",
                id: call.id,
                postId: call.postId,
                fromSeq: 2,
                toSeq: 2,
                startMs: 61_000,
                spokenAt: null,
              },
              anchor: { exact: "Ship it on Thursday", prefix: "", suffix: "", start: 0 },
            },
            content: [
              {
                type: "paragraph",
                content: [storyText("Ada", [{ type: "bold" }]), storyText(": Ship it on Thursday")],
              },
            ],
          },
        ],
        [storyReadBlock({ blockId: "quote-1", region: "body", origin: STORY_WRITER_ORIGIN })],
      );

      const { payload } = yield* snapshotOf(story.id, [{ storyId: story.id, read }]);
      const serialized = JSON.stringify(payload);

      expect(payload.blocks[1]).toMatchObject({
        _tag: "prose",
        content: {
          content: [
            {
              type: "storyQuote",
              attrs: { kind: "call", author: null },
              content: [{ content: [{ text: "Ada" }, { text: ": Ship it on Thursday" }] }],
            },
          ],
        },
      });

      for (const leak of ["http", "playback", "startMs", "fromSeq", call.postId, call.shareToken]) {
        expect(serialized).not.toContain(leak);
      }

      yield* db.call.update({ where: { id: call.id }, data: { recapDeletedAt: new Date() } });

      const recapGone = yield* honourStoryDeletes({
        payload,
        organizationId: REINTERSECT_ORG_ID,
        story,
      });

      expect(Array.map(recapGone.blocks, ({ id }) => id)).toStrictEqual(["intro-1"]);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "freezes live conversations as a list of the ones the story's readers can all see",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const elsewhere = yield* seedInternalCircle([{ memberId: BRUNO_MEMBER_ID, role: "owner" }]);
      const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
      const covered = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Pricing",
        createdAt: minutesAfterBase(0),
      });
      const hidden = yield* seedPost({
        teamId: elsewhere,
        authorId: BRUNO_MEMBER_ID,
        title: `${STORY_CANARY} plan`,
        createdAt: minutesAfterBase(1),
      });

      yield* Effect.forEach([covered, hidden], (post) =>
        db.storySource.create({
          data: {
            storyId: story.id,
            organizationId: REINTERSECT_ORG_ID,
            kind: "conversation",
            sourceKey: `conv:${post.id}`,
            postId: post.id,
            assignedBy: "machine",
            assignedRule: "similar",
            occurredAt: minutesAfterBase(0),
            lastActivityAt: minutesAfterBase(0),
            gateKind: "circle",
            gateKey: `circle:${post.teamId}`,
            gateTeamId: post.teamId,
          },
        }),
      );

      const { payload } = yield* snapshotOf(story.id, [
        {
          storyId: story.id,
          read: storyRead(
            [
              { type: "storyLive", attrs: { blockId: "live-1", kind: "conversations" } },
              { type: "storyLive", attrs: { blockId: "live-2", kind: "people" } },
            ],
            [storyReadBlock({ blockId: "live-1", region: "live", origin: null })],
          ),
        },
      ]);

      expect(payload.blocks).toMatchObject([
        { _tag: "conversations", id: "live-1", region: "live", items: [{ id: covered.id }] },
      ]);
      expect(JSON.stringify(payload)).not.toContain(STORY_CANARY);
    }, Effect.provide(TestLayer)),
  );

  it.scoped(
    "refuses a story between two people, a dismissed story and one the collab owner can't find",
    Effect.fn(function* () {
      const pair = yield* seedShareStory({
        audienceKind: "pair",
        audiencePairAId: BRUNO_MEMBER_ID,
        audiencePairBId: FABIA_MEMBER_ID,
      });
      const dismissed = yield* seedShareStory({
        audienceKind: "workspace",
        dismissedAt: minutesAfterBase(1),
      });
      const missing = yield* seedShareStory();

      expect(yield* Effect.exit(snapshotOf(pair.id, []))).toStrictEqual(refused("pair_story"));
      expect(yield* Effect.exit(snapshotOf(dismissed.id, []))).toStrictEqual(
        refused("story_closed"),
      );
      expect(yield* Effect.exit(snapshotOf(missing.id, []))).toStrictEqual(refused("no_story"));
    }, Effect.provide(TestLayer)),
  );
});
