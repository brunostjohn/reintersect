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
