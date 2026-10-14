import type { CircleStatusIcon } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { circleChatClientMutators } from "#mutations/index";

const createProactive = Effect.fn("test.createProactive")(function* () {
  const db = yield* PrismaService;
  const messageId = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id: messageId,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("This one has been waiting a while"),
    },
    ctx: BRUNO_CTX,
  });

  const proactive = yield* db.proactiveMessage.create({
    data: { teamId: ALL_HANDS_TEAM_ID, messageId, kind: "stuck" },
  });

  return proactive.id;
});

describe("[zero.client] circleChat.dismissProactive", () => {
  it.effect(
    "records feedback without dismissing when asked not to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const proactiveId = yield* createProactive();

        yield* runMutator(circleChatClientMutators.dismissProactive, {
          args: { teamId: ALL_HANDS_TEAM_ID, proactiveId, feedback: "helpful", dismiss: false },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.proactiveMessage.findUniqueOrThrow({ where: { id: proactiveId } }),
        ).toMatchObject({
          feedback: "helpful",
          feedbackByMemberId: BRUNO_MEMBER_ID,
          dismissedAt: null,
          dismissedByMemberId: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "dismisses by default",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const proactiveId = yield* createProactive();

        yield* runMutator(circleChatClientMutators.dismissProactive, {
          args: { teamId: ALL_HANDS_TEAM_ID, proactiveId },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.proactiveMessage.findUniqueOrThrow({ where: { id: proactiveId } }),
        ).toMatchObject({ feedback: null, dismissedByMemberId: BRUNO_MEMBER_ID });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const createStatus = Effect.fn("test.createStatus")(function* (state: "proposed" | "active") {
  const db = yield* PrismaService;

  const status = yield* db.circleStatus.create({
    data: { teamId: ALL_HANDS_TEAM_ID, phase: "doing", label: "In review", state },
  });

  return status.id;
});

const statusIcon = Effect.fn("test.statusIcon")(function* (statusId: string) {
  const db = yield* PrismaService;

  const status = yield* db.circleStatus.findUniqueOrThrow({ where: { id: statusId } });

  return status.icon;
});

describe("[zero.client] circleChat status icons", () => {
  it.effect(
    "sets an icon on rename, keeps it when the rename leaves it out and clears it with null",
    Effect.fn(
      function* () {
        const statusId = yield* createStatus("active");
        const rename = (icon?: CircleStatusIcon | null) =>
          runMutator(circleChatClientMutators.renameStatus, {
            args: { teamId: ALL_HANDS_TEAM_ID, statusId, label: "In review", icon },
            ctx: BRUNO_CTX,
          });

        yield* rename("eye");
        const set = yield* statusIcon(statusId);

        yield* rename();
        const kept = yield* statusIcon(statusId);

        yield* rename(null);
        const cleared = yield* statusIcon(statusId);

        expect(set).toBe("eye");
        expect(kept).toBe("eye");
        expect(cleared).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an icon outside the allowlist and leaves the status untouched",
    Effect.fn(
      function* () {
        const statusId = yield* createStatus("active");
        const notAnIcon: string = "skull-and-crossbones";

        const exit = yield* runMutator(circleChatClientMutators.renameStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            statusId,
            label: "Spooky",
            icon: notAnIcon as CircleStatusIcon,
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* statusIcon(statusId)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "applies an icon when a proposal is accepted, never when it's dismissed",
    Effect.fn(
      function* () {
        const accepted = yield* createStatus("proposed");
        const dismissed = yield* createStatus("proposed");

        yield* runMutator(circleChatClientMutators.reviewStatusProposal, {
          args: { teamId: ALL_HANDS_TEAM_ID, statusId: accepted, accept: true, icon: "rocket" },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.reviewStatusProposal, {
          args: { teamId: ALL_HANDS_TEAM_ID, statusId: dismissed, accept: false, icon: "rocket" },
          ctx: BRUNO_CTX,
        });

        expect(yield* statusIcon(accepted)).toBe("rocket");
        expect(yield* statusIcon(dismissed)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
