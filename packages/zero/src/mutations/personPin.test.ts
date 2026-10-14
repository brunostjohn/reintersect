import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NoActionsOnYourselfException, NotAllowedException } from "#effect/errors";
import { PERSON_PIN_LIMIT, personPinClientMutators } from "#mutations/index";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const pinsOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPersonPin.findMany({ where: { memberId }, orderBy: { position: "asc" } }),
  );

const teammates = (count: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* Effect.forEach(Array.makeBy(count, createId), (userId) =>
      Effect.gen(function* () {
        yield* db.user.create({
          data: {
            id: userId,
            name: "Pin Teammate",
            email: `${userId}@test.com`,
            emailVerified: true,
            firstName: "Pin",
            lastName: "Teammate",
          },
        });

        const member = yield* db.member.create({
          data: { id: createId(), userId, organizationId: REINTERSECT_ORG_ID, role: "member" },
        });

        return member.id;
      }),
    );
  });

const pin = (personId: string, position: string) =>
  runMutator(personPinClientMutators.pin, {
    args: { id: createId(), personId, position },
    ctx: BRUNO,
  });

describe("[zero.client] personPin.pin", () => {
  it.effect(
    "appends pins in order and treats a repeat pin as done",
    Effect.fn(
      function* () {
        yield* pin(FABIA_MEMBER_ID, "a0");
        yield* pin(AUSTIN_MEMBER_ID, "a0");
        yield* pin(FABIA_MEMBER_ID, "zz");

        const pins = yield* pinsOf(BRUNO_MEMBER_ID);

        expect(Array.map(pins, ({ pinnedMemberId }) => pinnedMemberId)).toEqual([
          FABIA_MEMBER_ID,
          AUSTIN_MEMBER_ID,
        ]);
        expect(pins[0]?.position).toBe("a0");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an eighth pin",
    Effect.fn(
      function* () {
        const memberIds = yield* teammates(PERSON_PIN_LIMIT + 1);
        const [last, ...rest] = Array.reverse(memberIds);

        yield* Effect.forEach(
          Array.reverse(rest),
          (memberId, index) => pin(memberId, `a${index}`),
          {
            discard: true,
          },
        );

        const result = yield* pin(last ?? "", "b0").pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Unpin someone to pin another person." })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "frees a slot when a pinned person leaves the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const memberIds = yield* teammates(PERSON_PIN_LIMIT + 1);
        const [last, ...rest] = Array.reverse(memberIds);
        const [gone] = rest;

        yield* Effect.forEach(
          Array.reverse(rest),
          (memberId, index) => pin(memberId, `a${index}`),
          {
            discard: true,
          },
        );
        yield* db.member.update({ where: { id: gone ?? "" }, data: { deactivated: true } });

        const result = yield* pin(last ?? "", "b0").pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses yourself and people outside the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const sandboxFabia = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: FABIA_USER_ID },
        });

        const self = yield* pin(BRUNO_MEMBER_ID, "a0").pipe(Effect.exit);
        const outsider = yield* pin(sandboxFabia.id, "a0").pipe(Effect.exit);

        expect(self).toStrictEqual(
          Exit.fail(new NoActionsOnYourselfException({ message: "You can't pin yourself." })),
        );
        expect(outsider).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That person isn't in this workspace." })),
        );
        expect(yield* pinsOf(BRUNO_MEMBER_ID)).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] personPin.unpin and move", () => {
  it.effect(
    "moves a pin between its neighbours and removes it on unpin",
    Effect.fn(
      function* () {
        const [first, second, third] = yield* teammates(3);

        yield* Effect.forEach([first, second, third], (memberId, index) =>
          pin(memberId ?? "", `a${index}`),
        );
        yield* runMutator(personPinClientMutators.move, {
          args: {
            personId: third ?? "",
            position: "a0V",
            beforePersonId: first ?? null,
            afterPersonId: second ?? null,
            method: "drag",
          },
          ctx: BRUNO,
        });

        const moved = yield* pinsOf(BRUNO_MEMBER_ID);

        expect(Array.map(moved, ({ pinnedMemberId }) => pinnedMemberId)).toEqual([
          first,
          third,
          second,
        ]);

        yield* runMutator(personPinClientMutators.unpin, {
          args: { personId: third ?? "" },
          ctx: BRUNO,
        });

        const remaining = yield* pinsOf(BRUNO_MEMBER_ID);

        expect(Array.map(remaining, ({ pinnedMemberId }) => pinnedMemberId)).toEqual([
          first,
          second,
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves someone else's pins alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.memberPersonPin.create({
          data: {
            id: createId(),
            memberId: FABIA_MEMBER_ID,
            pinnedMemberId: AUSTIN_MEMBER_ID,
            position: "a0",
          },
        });
        yield* runMutator(personPinClientMutators.unpin, {
          args: { personId: AUSTIN_MEMBER_ID },
          ctx: BRUNO,
        });

        expect(yield* pinsOf(FABIA_MEMBER_ID)).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
