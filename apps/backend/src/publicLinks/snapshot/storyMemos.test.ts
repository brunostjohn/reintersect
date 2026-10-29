import type { VoiceMemoStatus } from "@reintersect/database/generatedClient";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { Composio } from "@reintersect/effect/services";
import { Array, Effect, Layer } from "effect";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { storyPassagesTest } from "#mutations/server/stories/testFixtures";
import {
  STORY_WRITER_ORIGIN,
  seedShareStory,
  storyRead,
  storyReadBlock,
} from "#publicLinks/storyLinkFixtures";
import { createPublicLinksTestLayer } from "#publicLinks/testFixtures";
import { seedChatMessage } from "./chatTestFixtures";
import { buildStorySnapshot } from "./story";

const TOKEN = "s".repeat(43);

const MEMO_WORDS = "Forty is the floor for Acme, and procurement signs on Thursday.";

const TestLayer = Layer.mergeAll(
  createPublicLinksTestLayer(),
  KeyValueStore.layerMemory,
  Layer.succeed(Composio, {} as unknown as Composio),
);

const memoDocument = (fileUploadId: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "From the Acme call" }] },
    {
      type: "voiceMemo",
      attrs: {
        id: fileUploadId,
        durationMs: 64_000,
        peaks: [0.25, 0.75],
        mimeType: "audio/webm",
        size: 48_000,
      },
    },
  ],
});

interface SeedMemoOptions {
  readonly teamId: string;
  readonly commentId: string;
  readonly fileUploadId: string;
  readonly status: VoiceMemoStatus;
}

const seedMemo = Effect.fn("test.seedStoryMemo")(function* ({
  teamId,
  commentId,
  fileUploadId,
  status,
}: SeedMemoOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 48_000,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `test/files/${fileUploadId}`,
      status: "Uploaded",
    },
  });

  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId,
      teamId,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 64_000,
      status,
    },
    select: { id: true },
  });

  if (status !== "ready") return;

  const person = yield* db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "external",
      name: "Sam Lee",
      normalizedName: "sam lee",
    },
    select: { id: true },
  });
  const speaker = yield* db.voiceMemoSpeaker.create({
    data: { memoId: memo.id, index: 0, personId: person.id, resolution: "auto" },
    select: { id: true },
  });

  yield* db.voiceMemoSegment.create({
    data: {
      memoId: memo.id,
      seq: 0,
      speakerId: speaker.id,
      startMs: 1000,
      endMs: 6000,
      text: MEMO_WORDS,
      wordCount: 11,
    },
  });
});

describe("buildStorySnapshot voice memos", () => {
  it.scoped(
    "freezes a ready memo's transcript lines in place of its audio and keeps no player data",
    Effect.fn(function* () {
      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const spokenUpload = createId();
      const pendingUpload = createId();
      const spoken = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(0),
        text: "From the Acme call",
        content: memoDocument(spokenUpload),
      });
      const pending = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "From the Acme call",
        content: memoDocument(pendingUpload),
      });

      yield* seedMemo({ teamId, commentId: spoken, fileUploadId: spokenUpload, status: "ready" });
      yield* seedMemo({
        teamId,
        commentId: pending,
        fileUploadId: pendingUpload,
        status: "pending",
      });

      const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
      const read = storyRead(
        [
          {
            type: "messageRun",
            attrs: {
              blockId: "run-1",
              source: { kind: "circle", teamId },
              messageIds: [spoken, pending],
            },
          },
        ],
        [storyReadBlock({ blockId: "run-1", region: "body", origin: STORY_WRITER_ORIGIN })],
      );

      const { payload } = yield* buildStorySnapshot({
        link: { organizationId: REINTERSECT_ORG_ID, storyId: story.id },
        token: TOKEN,
      }).pipe(Effect.provide(storyPassagesTest([], [{ storyId: story.id, read }])));
      const messages = Array.flatMap(payload.blocks, (block) =>
        block._tag === "messageRun" ? block.messages : [],
      );
      const json = JSON.stringify(payload);

      expect(Array.map(messages, ({ id }) => id)).toStrictEqual([spoken, pending]);
      expect(messages[0]?.memos).toStrictEqual([
        { lines: [{ speaker: "Sam Lee", probable: true, text: MEMO_WORDS }] },
      ]);
      expect(JSON.stringify(messages[0]?.content)).toContain("From the Acme call");
      expect(messages[1]?.memos).toBeUndefined();
      expect(json).not.toContain(spokenUpload);
      expect(json).not.toContain(pendingUpload);
      expect(json).not.toContain("audio/webm");
      expect(json).not.toContain("durationMs");
      expect(json).not.toContain("peaks");
    }, Effect.provide(TestLayer)),
  );
});
