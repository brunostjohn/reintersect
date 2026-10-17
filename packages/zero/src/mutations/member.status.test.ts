import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { memberPresence, memberPresenceSelect } from "@reintersect/database/turnState";
import { CUSTOM_STATUS_TEXT_MAX } from "@reintersect/effect/schema";
import { Effect, Equal, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { memberClientMutators } from "#mutations/index";

const DAY_MILLIS = 86_400_000;

const UNTIL = Date.now() + 2 * DAY_MILLIS;

const UNTIL_REJECTED = new InvalidArgumentException({
  argumentName: "until",
  message: "A status must end in the future and within a year.",
});

const OTHER_MEMBER_CTX = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const statusOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.member.findUniqueOrThrow({
      where: { id: memberId },
      select: { dndCallsRing: true, ...memberPresenceSelect },
    }),
  ).pipe(Effect.map((row) => ({ ...memberPresence(row), dndCallsRing: row.dndCallsRing })));

describe("[zero.client] member.setPresenceOverride", () => {
  it.effect(
    "sets the caller's override and its end, then clears both",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(memberClientMutators.setPresenceOverride, {
          args: { override: "dnd", until: UNTIL, duration: "4h" },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          presenceOverride: "dnd",
          presenceOverrideUntil: new Date(UNTIL),
        });
        expect(
          yield* db.memberPresence.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } }),
        ).toMatchObject({ presenceOverride: "dnd", presenceOverrideUntil: new Date(UNTIL) });

        yield* runMutator(memberClientMutators.setPresenceOverride, {
          args: { override: null, until: UNTIL },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          presenceOverride: null,
          presenceOverrideUntil: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps an override without an end",
    Effect.fn(
      function* () {
        yield* runMutator(memberClientMutators.setPresenceOverride, {
          args: { override: "invisible", until: null, duration: "forever" },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          presenceOverride: "invisible",
          presenceOverrideUntil: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "takes a typed end inside the next year and refuses one in the past or past a year",
    Effect.fn(
      function* () {
        const typed = Date.now() + 3 * DAY_MILLIS;
        const refused = yield* Effect.forEach(
          [Date.now() - 60_000, Date.now() + 367 * DAY_MILLIS],
          (until) =>
            runMutator(memberClientMutators.setPresenceOverride, {
              args: { override: "dnd", until, source: "typed" },
              ctx: BRUNO_CTX,
            }).pipe(Effect.exit),
        );

        expect(refused.every((exit) => Equal.equals(exit, Exit.fail(UNTIL_REJECTED)))).toBe(true);
        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({ presenceOverride: null });

        yield* runMutator(memberClientMutators.setPresenceOverride, {
          args: { override: "dnd", until: typed, source: "typed" },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          presenceOverride: "dnd",
          presenceOverrideUntil: new Date(typed),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves another member's row alone",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberClientMutators.setPresenceOverride, {
          args: { override: "idle", until: null },
          ctx: OTHER_MEMBER_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* statusOf(FABIA_MEMBER_ID)).toMatchObject({ presenceOverride: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.setCustomStatus", () => {
  it.effect(
    "stores the emoji, trimmed text and end",
    Effect.fn(
      function* () {
        yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji: "🌴", text: "  On holiday  ", until: UNTIL, duration: "week" },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          customStatusEmoji: "🌴",
          customStatusText: "On holiday",
          customStatusUntil: new Date(UNTIL),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stores blank text as no text and accepts a custom emoji",
    Effect.fn(
      function* () {
        yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji: "custom:emoji-1", text: "   ", until: null },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          customStatusEmoji: "custom:emoji-1",
          customStatusText: null,
          customStatusUntil: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect.each(["", "custom:"])(
    "rejects the emoji %j",
    Effect.fn(
      function* (emoji) {
        const result = yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji, text: "Out", until: null },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "emoji",
                message: "Choose a valid emoji.",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({ customStatusEmoji: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a typed end that has already passed",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji: "🌴", text: null, until: Date.now() - 60_000, source: "typed" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(UNTIL_REJECTED))).toBe(true);
        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({ customStatusEmoji: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects text longer than the limit after trimming",
    Effect.fn(
      function* () {
        const atLimit = `  ${"a".repeat(CUSTOM_STATUS_TEXT_MAX)}  `;
        const overLimit = "a".repeat(CUSTOM_STATUS_TEXT_MAX + 1);

        yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji: "🎧", text: atLimit, until: null },
          ctx: BRUNO_CTX,
        });

        const result = yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji: "🎧", text: overLimit, until: null },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "text",
                message: `A status can be at most ${CUSTOM_STATUS_TEXT_MAX} characters.`,
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          customStatusText: "a".repeat(CUSTOM_STATUS_TEXT_MAX),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves another member's row alone",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji: "🌴", text: null, until: null },
          ctx: OTHER_MEMBER_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* statusOf(FABIA_MEMBER_ID)).toMatchObject({ customStatusEmoji: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.clearCustomStatus", () => {
  it.effect(
    "clears the emoji, text and end",
    Effect.fn(
      function* () {
        yield* runMutator(memberClientMutators.setCustomStatus, {
          args: { emoji: "🤒", text: "Out sick", until: UNTIL },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberClientMutators.clearCustomStatus, { args: {}, ctx: BRUNO_CTX });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({
          customStatusEmoji: null,
          customStatusText: null,
          customStatusUntil: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.setDndCallsRing", () => {
  it.effect(
    "turns call rings during do not disturb off and back on",
    Effect.fn(
      function* () {
        yield* runMutator(memberClientMutators.setDndCallsRing, {
          args: { enabled: false },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({ dndCallsRing: false });

        yield* runMutator(memberClientMutators.setDndCallsRing, {
          args: { enabled: true },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusOf(BRUNO_MEMBER_ID)).toMatchObject({ dndCallsRing: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves another member's row alone",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberClientMutators.setDndCallsRing, {
          args: { enabled: false },
          ctx: OTHER_MEMBER_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* statusOf(FABIA_MEMBER_ID)).toMatchObject({ dndCallsRing: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
