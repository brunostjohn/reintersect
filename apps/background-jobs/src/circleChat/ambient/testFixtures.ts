import type { JSONContent } from "@tiptap/core";
import type { JevFailure } from "#circleChat/jev/types";
import type { AmbientJevState } from "./state.ts";
import type { AmbientJevAnswers, AmbientWindowBounds } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { TypeSafe } from "@reintersect/effect/services";
import {
  documentNode,
  paragraphNode,
  reintersectMentionNode,
  textDocument,
  textNode,
  voiceMemoNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Context, Effect, Layer, Record, Ref } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { detectTestLayer } from "#circleChat/proactive/detectFixtures";
import { PROACTIVE_NOW } from "#circleChat/proactive/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { runAmbientPass } from "./pass.ts";

export const AMBIENT_NOW = PROACTIVE_NOW;

export const AMBIENT_TEST_TIMEOUT = { timeout: 60_000 };

export const secondsAgo = (seconds: number) => new Date(AMBIENT_NOW - seconds * 1000);

export const WINDOW: AmbientWindowBounds = {
  fromMs: AMBIENT_NOW - 120_000,
  throughMs: AMBIENT_NOW,
};

const QUIET: AmbientJevAnswers = {
  ask: 0.05,
  revisit: 0.05,
  incident: 0.05,
  to_agent: 0.05,
  handled: 0.05,
  social: 0.05,
};

export const jevAnswers = (scores: Partial<AmbientJevAnswers>) =>
  Record.map({ ...QUIET, ...scores }, (score) => ({ type: "noul", noul: score }));

export type JevScript = (state: AmbientJevState) => Effect.Effect<unknown, JevFailure>;

export class AmbientJevStates extends Context.Tag(
  "@reintersect/background-jobs/test/AmbientJevStates",
)<AmbientJevStates, Ref.Ref<ReadonlyArray<AmbientJevState>>>() {}

const scriptedJev = (script: JevScript) =>
  Layer.unwrapEffect(
    Effect.gen(function* () {
      const states = yield* Ref.make<ReadonlyArray<AmbientJevState>>([]);

      return Layer.merge(
        Layer.succeed(AmbientJevStates, states),
        Layer.succeed(
          TypeSafe,
          TypeSafe.make({
            isConfigured: true,
            systemOne: ({ state }) =>
              Ref.update(states, Array.append(state as AmbientJevState)).pipe(
                Effect.zipRight(script(state as AmbientJevState)),
                Effect.map((answers) => ({
                  model: "jev-test",
                  answers,
                  usage: { input_tokens: 140, output_tokens: 6 },
                })),
              ) as never,
          }),
        ),
      );
    }),
  );

export const ambientTestLayer = (script: JevScript) =>
  Layer.merge(detectTestLayer({}), scriptedJev(script));

export const seedUsablePool = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceModelPoolStatus.upsert({
    where: { organizationId: REINTERSECT_ORG_ID },
    create: { organizationId: REINTERSECT_ORG_ID, claudeUsable: true },
    update: { claudeUsable: true },
  });
});

export interface MessageFixture {
  readonly teamId: string;
  readonly postId: string | null;
  readonly authorId: string;
  readonly at: Date;
  readonly content?: JSONContent;
  readonly text?: string;
  readonly replyToMessageId?: string;
  readonly saidAt?: Date;
  readonly uploadStaged?: boolean;
}

export const seedMessage = Effect.fn("test.ambient.message")(function* ({
  teamId,
  postId,
  authorId,
  at,
  text = "Hello",
  content = textDocument(text),
  replyToMessageId,
  saidAt,
  uploadStaged = false,
}: MessageFixture) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId,
      postId,
      authorId,
      filing: postId === null ? "pending" : "machine",
      content,
      createdAt: at,
      replyToMessageId: replyToMessageId ?? null,
      saidAt: saidAt ?? null,
      uploadStaged,
    },
  });

  return id;
});

export interface MemoMessageFixture extends Omit<MessageFixture, "content" | "text"> {
  readonly words: string;
  readonly transcribedAt: Date | null;
  readonly ambientAt?: Date | null;
}

export const seedMemoMessage = Effect.fn("test.ambient.memoMessage")(function* ({
  words,
  transcribedAt,
  ambientAt = null,
  ...message
}: MemoMessageFixture) {
  const db = yield* PrismaService;

  const uploadId = createId();
  const memo = { id: uploadId, durationMs: 4000, peaks: [], mimeType: "audio/webm", size: 2048 };
  const id = yield* seedMessage({ ...message, content: documentNode([voiceMemoNode(memo)]) });

  yield* db.fileUpload.create({
    data: {
      id: uploadId,
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 2048,
      memberId: message.authorId,
      bucket: "aphrodite",
      objectUrl: `voice/memos/${uploadId}.webm`,
      status: "Uploaded",
      uploadLocation: "Comment",
      locationId: id,
      teamId: message.teamId,
      commentId: id,
    },
  });

  const voiceMemo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: uploadId,
      teamId: message.teamId,
      commentId: id,
      senderMemberId: message.authorId,
      durationMs: memo.durationMs,
      status: transcribedAt === null ? "transcribing" : "ready",
      transcribedAt,
      ambientAt,
      createdAt: message.at,
    },
    select: { id: true },
  });
  const speaker = yield* db.voiceMemoSpeaker.create({
    data: { memoId: voiceMemo.id, index: 0, resolution: "confirmed" },
    select: { id: true },
  });

  yield* db.voiceMemoSegment.create({
    data: {
      memoId: voiceMemo.id,
      seq: 0,
      speakerId: speaker.id,
      startMs: 0,
      endMs: memo.durationMs,
      text: words,
      wordCount: words.split(" ").length,
    },
  });

  return { id, memoId: voiceMemo.id };
});

export const seedAgentMessage = Effect.fn("test.ambient.agentMessage")(function* (
  options: Omit<MessageFixture, "authorId">,
) {
  yield* ensureAgentActor;

  return yield* seedMessage({ ...options, authorId: CIRCLE_AGENT_ACTOR_ID });
});

export const mentioningReintersect = (text: string) =>
  documentNode([paragraphNode([reintersectMentionNode(), textNode(` ${text}`)])]);

export const seedInstruction = Effect.fn("test.ambient.instruction")(function* (
  teamId: string,
  text: string,
) {
  const db = yield* PrismaService;

  yield* db.circleAgentNote.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audience: "circle",
      teamId,
      kind: "instruction",
      text,
      authorKind: "agent",
      createdAt: secondsAgo(3600),
    },
  });
});

export const ambientRows = Effect.fn("test.ambient.rows")(function* (teamId: string) {
  const db = yield* PrismaService;

  return yield* db.circleTaskLog.findMany({
    where: { teamId, task: "ambient" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      pass: true,
      promptName: true,
      requestKey: true,
      postIds: true,
      messageIds: true,
      output: true,
    },
  });
});

export const runPass = (teamId: string, window: AmbientWindowBounds = WINDOW) =>
  runAmbientPass({ teamId, window, requestKey: `circle-agent-ambient-${teamId}-test` }).pipe(
    Effect.locally(MemoryFeatureGateOverride, true),
  );
