import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { postDraftClientMutators } from "#mutations/index";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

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

describe("[zero.client] postDraft.promote", () => {
  it.effect(
    "should insert an owned draft",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const mutatorResult = yield* runMutator(postDraftClientMutators.promote, {
          args: snapshot(id, "first", BRUNO_TEAM_ID),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const draft = yield* db.postDraft
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(draft.memberId).toBe(BRUNO_MEMBER_ID);
        expect(draft.teamId).toBe(BRUNO_TEAM_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should make retries of the same stable id idempotent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(postDraftClientMutators.promote, {
          args: snapshot(id, "first"),
          ctx: BRUNO_CTX,
        });
        yield* runMutator(postDraftClientMutators.promote, {
          args: snapshot(id, "second"),
          ctx: BRUNO_CTX,
        });

        const drafts = yield* db.postDraft.findMany({ where: { memberId: BRUNO_MEMBER_ID } });
        expect(drafts).toHaveLength(1);
        expect(drafts[0]?.title).toStrictEqual(doc("second title"));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] postDraft.save", () => {
  it.effect(
    "should update an existing owned draft, including clearing the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(postDraftClientMutators.promote, {
          args: snapshot(id, "before", BRUNO_TEAM_ID),
          ctx: BRUNO_CTX,
        });

        const mutatorResult = yield* runMutator(postDraftClientMutators.save, {
          args: snapshot(id, "after", null),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const draft = yield* db.postDraft
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(draft.title).toStrictEqual(doc("after title"));
        expect(draft.teamId).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should never recreate a missing draft",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const mutatorResult = yield* runMutator(postDraftClientMutators.save, {
          args: snapshot(id, "ghost"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const draft = yield* db.postDraft.findFirst({ where: { id } });
        expect(draft).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not update another member's draft",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(postDraftClientMutators.promote, {
          args: snapshot(id, "brunos"),
          ctx: BRUNO_CTX,
        });

        const mutatorResult = yield* runMutator(postDraftClientMutators.save, {
          args: snapshot(id, "austins"),
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const draft = yield* db.postDraft
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));
        expect(draft.title).toStrictEqual(doc("brunos title"));
        expect(draft.memberId).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] postDraft.delete", () => {
  it.effect(
    "should delete an owned draft and treat missing ids as a no-op",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(postDraftClientMutators.promote, {
          args: snapshot(id, "deletable"),
          ctx: BRUNO_CTX,
        });

        const firstDelete = yield* runMutator(postDraftClientMutators.delete, {
          args: { id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(firstDelete).toStrictEqual(Exit.succeed(undefined));

        const secondDelete = yield* runMutator(postDraftClientMutators.delete, {
          args: { id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(secondDelete).toStrictEqual(Exit.succeed(undefined));

        const draft = yield* db.postDraft.findFirst({ where: { id } });
        expect(draft).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not delete or reveal another member's draft",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(postDraftClientMutators.promote, {
          args: snapshot(id, "brunos"),
          ctx: BRUNO_CTX,
        });

        const mutatorResult = yield* runMutator(postDraftClientMutators.delete, {
          args: { id },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const draft = yield* db.postDraft.findFirst({ where: { id } });
        expect(draft).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
