import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Option } from "effect";
import {
  createFileUpload,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { postServerMutators } from "#mutations/server/post";
import { postDraftServerMutators } from "#mutations/server/postDraft";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const docWithFile = (text: string, uploadId: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text }] },
    { type: "file", attrs: { id: uploadId } },
  ],
});

const publishArgs = (options: { content: JSONContent; draftId?: string }) => {
  const createdAt = Date.now();

  return {
    title: doc("publish drafts"),
    content: options.content,
    teamSlug: "bruno-only",
    id: `publish-drafts-${createId().slice(0, 8)}`,
    createdAt,
    eventId: createUlid(createdAt),
    ...(options.draftId === undefined ? {} : { draftId: options.draftId }),
  };
};

const promoteBrunoDraft = Effect.fn("promoteBrunoDraft")(function* (content: JSONContent) {
  const id = createId();

  yield* runMutator(postDraftServerMutators.promote, {
    args: { id, title: doc("draft title"), content, teamId: null, updatedAt: 1 },
    ctx: BRUNO_CTX,
  });

  return id;
});

describe("[zero.server] post.create with draftId", () => {
  it.effect(
    "should consume the owned draft and transfer its uploads to the post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const referenced = yield* createFileUpload();
        const leftover = yield* createFileUpload();
        const draftId = yield* promoteBrunoDraft({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "both files" }] },
            { type: "file", attrs: { id: referenced.id } },
            { type: "file", attrs: { id: leftover.id } },
          ],
        });

        const args = publishArgs({
          content: docWithFile("published", referenced.id),
          draftId,
        });
        const mutatorResult = yield* runMutator(postServerMutators.create, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findFirst({ where: { id: args.id } });
        expect(post).not.toBeNull();

        const draft = yield* db.postDraft.findFirst({ where: { id: draftId } });
        expect(draft).toBeNull();

        const transferred = yield* db.fileUpload
          .findFirst({ where: { id: referenced.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(transferred.uploadLocation).toBe("Post");
        expect(transferred.locationId).toBe(args.id);
        expect(transferred.status).toBe("Uploaded");

        const abandoned = yield* db.fileUpload
          .findFirst({ where: { id: leftover.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(abandoned.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should publish without a draftId exactly as before",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const upload = yield* createFileUpload();

        const args = publishArgs({ content: docWithFile("plain", upload.id) });
        const mutatorResult = yield* runMutator(postServerMutators.create, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const associated = yield* db.fileUpload
          .findFirst({ where: { id: upload.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(associated.uploadLocation).toBe("Post");
        expect(associated.locationId).toBe(args.id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should treat missing and foreign draft ids as no-ops without an existence oracle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const austinDraftContent = doc("austins draft");
        const austinDraftId = createId();
        yield* runMutator(postDraftServerMutators.promote, {
          args: {
            id: austinDraftId,
            title: doc("austins"),
            content: austinDraftContent,
            teamId: null,
            updatedAt: 1,
          },
          ctx: AUSTIN_CTX,
        });

        const withMissing = yield* runMutator(postServerMutators.create, {
          args: publishArgs({ content: doc("missing draft"), draftId: createId() }),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(withMissing).toStrictEqual(Exit.succeed(undefined));

        const withForeign = yield* runMutator(postServerMutators.create, {
          args: publishArgs({ content: doc("foreign draft"), draftId: austinDraftId }),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(withForeign).toStrictEqual(Exit.succeed(undefined));

        const austinDraft = yield* db.postDraft.findFirst({ where: { id: austinDraftId } });
        expect(austinDraft).not.toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should roll the post and draft deletion back together",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const draftId = yield* promoteBrunoDraft(doc("still here"));

        const args = publishArgs({
          content: docWithFile("broken", createId()),
          draftId,
        });
        const mutatorResult = yield* runMutator(postServerMutators.create, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);

        const post = yield* db.teamMessageBoardPost.findFirst({ where: { id: args.id } });
        expect(post).toBeNull();

        const draft = yield* db.postDraft.findFirst({ where: { id: draftId } });
        expect(draft).not.toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
