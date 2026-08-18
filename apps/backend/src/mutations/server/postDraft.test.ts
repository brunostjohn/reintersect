import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AlreadyExistsException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createFileUpload,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { postDraftServerMutators } from "#mutations/server/postDraft";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const emptyDoc = () => ({ type: "doc", content: [] });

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

const snapshot = (id: string, text: string, teamId: string | null = null) => ({
  id,
  title: doc(`${text} title`),
  content: doc(`${text} body`),
  teamId,
  updatedAt: 1_754_000_000_000,
});

describe("[zero.server] postDraft.promote", () => {
  it.effect(
    "should insert an owned draft with the authoritative timestamp",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const before = Date.now();

        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: snapshot(id, "server", BRUNO_TEAM_ID),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const draft = yield* db.postDraft
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(draft.memberId).toBe(BRUNO_MEMBER_ID);
        expect(draft.updatedAt.getTime()).not.toBe(snapshot(id, "server").updatedAt);
        expect(draft.updatedAt.getTime()).toBeGreaterThanOrEqual(before);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should allow a title-only draft without a circle",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: { ...snapshot(createId(), "title only"), content: emptyDoc() },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject a combined empty snapshot",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: { ...snapshot(createId(), "empty"), title: emptyDoc(), content: emptyDoc() },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expectParseError(mutatorResult, "A draft requires a title or content");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject placeholder nodes in draft content",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: {
            ...snapshot(createId(), "uploading"),
            content: { type: "doc", content: [{ type: "filePlaceholder" }] },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expectParseError(mutatorResult, "Content has placeholder nodes");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject placeholder nodes in the draft title",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: {
            ...snapshot(createId(), "uploading"),
            title: { type: "doc", content: [{ type: "filePlaceholder" }] },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expectParseError(mutatorResult, "Content has placeholder nodes");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should allow mentions in the draft title",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: {
            ...snapshot(createId(), "mentioned"),
            title: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "mention", attrs: { id: BRUNO_MEMBER_ID } }],
                },
              ],
            },
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject an inaccessible circle",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: snapshot(createId(), "foreign circle", AUSTIN_TEAM_ID),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject a colliding id owned by another member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(postDraftServerMutators.promote, {
          args: snapshot(id, "austins"),
          ctx: AUSTIN_CTX,
        });

        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: snapshot(id, "brunos"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              entityName: "postDraft",
              message: "Draft id is not available",
            }),
          ),
        );

        const draft = yield* db.postDraft
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(draft.memberId).toBe(AUSTIN_MEMBER_ID);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject a deactivated member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { deactivated: true },
        });

        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: snapshot(createId(), "deactivated"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const docWithFile = (text: string, uploadId: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text }] },
    { type: "file", attrs: { id: uploadId } },
  ],
});

describe("[zero.server] postDraft attachments", () => {
  it.effect(
    "should associate referenced uploads with the draft on promote",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const upload = yield* createFileUpload();

        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: { ...snapshot(id, "with file"), content: docWithFile("with file", upload.id) },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const associated = yield* db.fileUpload
          .findFirst({ where: { id: upload.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(associated.uploadLocation).toBe("PostDraft");
        expect(associated.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should keep a removed upload owned by the draft while associating added ones",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const first = yield* createFileUpload();
        const second = yield* createFileUpload();

        yield* runMutator(postDraftServerMutators.promote, {
          args: { ...snapshot(id, "first"), content: docWithFile("first", first.id) },
          ctx: BRUNO_CTX,
        });

        const saveResult = yield* runMutator(postDraftServerMutators.save, {
          args: { ...snapshot(id, "second"), content: docWithFile("second", second.id) },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(saveResult).toStrictEqual(Exit.succeed(undefined));

        const kept = yield* db.fileUpload
          .findFirst({ where: { id: first.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(kept.uploadLocation).toBe("PostDraft");
        expect(kept.locationId).toBe(id);
        expect(kept.status).toBe("Uploaded");

        const added = yield* db.fileUpload
          .findFirst({ where: { id: second.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(added.uploadLocation).toBe("PostDraft");
        expect(added.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should reject uploads owned by another member and keep the draft unwritten",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const foreign = yield* createFileUpload({ memberId: AUSTIN_MEMBER_ID });

        const mutatorResult = yield* runMutator(postDraftServerMutators.promote, {
          args: { ...snapshot(id, "stolen"), content: docWithFile("stolen", foreign.id) },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);

        const draft = yield* db.postDraft.findFirst({ where: { id } });
        expect(draft).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark owned uploads for deletion on delete and never foreign ones",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const upload = yield* createFileUpload();

        yield* runMutator(postDraftServerMutators.promote, {
          args: { ...snapshot(id, "doomed"), content: docWithFile("doomed", upload.id) },
          ctx: BRUNO_CTX,
        });

        const foreignDelete = yield* runMutator(postDraftServerMutators.delete, {
          args: { id },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        expect(foreignDelete).toStrictEqual(Exit.succeed(undefined));

        const untouched = yield* db.fileUpload
          .findFirst({ where: { id: upload.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(untouched.status).toBe("Uploaded");

        yield* runMutator(postDraftServerMutators.delete, { args: { id }, ctx: BRUNO_CTX });

        const marked = yield* db.fileUpload
          .findFirst({ where: { id: upload.id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(marked.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] postDraft.save", () => {
  it.effect(
    "should update an owned draft with the authoritative timestamp and never recreate a missing one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const before = Date.now();

        yield* runMutator(postDraftServerMutators.promote, {
          args: snapshot(id, "before", BRUNO_TEAM_ID),
          ctx: BRUNO_CTX,
        });

        const saveResult = yield* runMutator(postDraftServerMutators.save, {
          args: snapshot(id, "after", null),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(saveResult).toStrictEqual(Exit.succeed(undefined));

        const draft = yield* db.postDraft
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(draft.title).toStrictEqual(doc("after title"));
        expect(draft.teamId).toBeNull();
        expect(draft.updatedAt.getTime()).not.toBe(snapshot(id, "after").updatedAt);
        expect(draft.updatedAt.getTime()).toBeGreaterThanOrEqual(before);

        yield* runMutator(postDraftServerMutators.delete, { args: { id }, ctx: BRUNO_CTX });

        const missingResult = yield* runMutator(postDraftServerMutators.save, {
          args: snapshot(id, "ghost"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(missingResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const recreated = yield* db.postDraft.findFirst({ where: { id } });
        expect(recreated).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] postDraft.delete", () => {
  it.effect(
    "should delete idempotently without revealing foreign drafts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(postDraftServerMutators.promote, {
          args: snapshot(id, "austins"),
          ctx: AUSTIN_CTX,
        });

        const foreignDelete = yield* runMutator(postDraftServerMutators.delete, {
          args: { id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(foreignDelete).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.postDraft.findFirst({ where: { id } })).not.toBeNull();

        const ownedDelete = yield* runMutator(postDraftServerMutators.delete, {
          args: { id },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        expect(ownedDelete).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.postDraft.findFirst({ where: { id } })).toBeNull();

        const repeatedDelete = yield* runMutator(postDraftServerMutators.delete, {
          args: { id },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        expect(repeatedDelete).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
