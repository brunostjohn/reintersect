import type { CircleChatStructuringRequest } from "#circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, Ref } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { commentServerMutators } from "#mutations/server/comment";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const EDITED = textDocument("Friday, not Thursday");

const send = Effect.fn("test.send")(function* (postId?: string) {
  const createdAt = Date.now();
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: validParagraphContent,
      postId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const structuringAfterEdit = Effect.fn("test.structuringAfterEdit")(function* (id: string) {
  const requests = yield* Ref.make<ReadonlyArray<CircleChatStructuringRequest>>([]);

  yield* runMutator(commentServerMutators.edit, {
    args: { id, content: EDITED },
    ctx: BRUNO_CTX,
  }).pipe(
    Effect.provideService(CircleChatStructuringScheduler, {
      schedule: (request) => Ref.update(requests, Array.append(request)),
      steerRun: () => Effect.void,
    }),
  );

  return Array.filter(yield* Ref.get(requests), ({ recheck }) => recheck !== undefined);
});

const entryOf = Effect.fn("test.entryOf")(function* (messageId: string) {
  const db = yield* PrismaService;

  const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
    where: { messageId },
    select: { id: true },
  });

  return entry.id;
});

const editKey = Effect.fn("test.editKey")(function* (id: string) {
  const db = yield* PrismaService;

  const { editedAt } = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id },
    select: { editedAt: true },
  });

  return `edit-${id}-${Option.getOrThrow(Option.fromNullable(editedAt)).getTime()}`;
});

describe("[zero.server] chat message edits re-run structuring", () => {
  it.effect(
    "rechecks an edited unfiled chat message under its edit key and rewinds its small talk memory",
    Effect.fn(
      function* () {
        const id = yield* send();
        const requests = yield* structuringAfterEdit(id);

        expect(requests).toEqual([
          {
            teamId: ALL_HANDS_TEAM_ID,
            unfiledMessageIds: [],
            conversationIds: [],
            recheck: { placeRequestKey: yield* editKey(id), messageIds: [id] },
            smalltalkRewindEntryId: yield* entryOf(id),
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rechecks an edited filed chat message and refreshes its conversation's card",
    Effect.fn(
      function* () {
        const first = yield* send();
        const postId = createId();

        yield* runMutator(circleChatServerMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId: first, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });

        const filed = yield* send(postId);
        const requests = yield* structuringAfterEdit(filed);

        expect(requests).toEqual([
          {
            teamId: ALL_HANDS_TEAM_ID,
            unfiledMessageIds: [],
            conversationIds: [postId],
            recheck: { placeRequestKey: yield* editKey(filed), messageIds: [filed] },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a conversation reply that never reached the chat stream alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id,
            postId: testPostId(0),
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        expect(yield* structuringAfterEdit(id)).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
