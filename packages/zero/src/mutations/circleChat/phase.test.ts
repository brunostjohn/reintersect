import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Equal, Exit, Option } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import {
  circleChatClientMutators,
  circleChatSystemMutators,
  conversationNudgeClientMutators,
  postClientMutators,
} from "#mutations/index";

const createConversation = Effect.fn("test.createConversation")(function* () {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const card = Effect.fn("test.card")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
});

interface MachinePhaseOptions {
  readonly postId: string;
  readonly phase: "discussing" | "doing" | "decided" | "quiet";
  readonly evidenceAt: number;
}

const applyMachinePhase = ({ postId, phase, evidenceAt }: MachinePhaseOptions) =>
  runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [],
      placements: [],
      cardUpdates: [],
      phaseChanges: [{ postId, phase, changeId: createId(), evidenceAt, cause: "model" }],
    },
    ctx: BRUNO_CTX,
  });

const chatMessage = Effect.fn("test.chatMessage")(function* (createdAt: number) {
  const id = createId();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("Ship the pricing page on Friday"),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

interface StructureOptions {
  readonly postId: string;
  readonly phase: "discussing" | "waiting" | "agreed";
  readonly agreedMessageId?: string;
  readonly callAgreement?: boolean;
}

const structure = Effect.fn("test.structure")(function* ({
  postId,
  phase,
  agreedMessageId,
  callAgreement = false,
}: StructureOptions) {
  const { revision } = yield* card(postId);

  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [],
      placements: [],
      cardUpdates: [
        ...Array.map(Option.toArray(Option.fromNullable(agreedMessageId)), (id) => ({
          postId,
          revision: revision + 1,
          agreedStatement: "Ship the pricing page on Friday",
          agreedMessageId: id,
          agreedEvidenceMessageIds: [id],
          agreedProposalScore: 0.8,
        })),
        ...(callAgreement
          ? [
              {
                postId,
                revision: revision + 1,
                agreedStatement: "Pilot at 40 seats for six weeks",
                agreedMessageId: null,
                agreedEvidenceMessageIds: [],
              },
            ]
          : []),
      ],
      phaseChanges: [
        {
          postId,
          phase,
          changeId: createId(),
          evidenceAt: Date.now(),
          cause: "model",
          waitingOnMemberIds: phase === "waiting" ? [FABIA_MEMBER_ID] : [],
        },
      ],
    },
    ctx: BRUNO_CTX,
  });
});

const agreedDismissals = Effect.fn("test.agreedDismissals")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.memberConversationNudgeDismissal.count({ where: { postId, nudge: "agreed" } });
});

const agreedConversation = Effect.gen(function* () {
  const postId = yield* createConversation();
  const agreedMessageId = yield* chatMessage(Date.now() - 2 * 60_000);

  yield* structure({ postId, phase: "agreed", agreedMessageId });

  return postId;
});

const agreedThenDismissed = Effect.gen(function* () {
  const postId = yield* agreedConversation;

  yield* runMutator(conversationNudgeClientMutators.dismiss, {
    args: { postId, nudge: "agreed", dismissedAt: Date.now() },
    ctx: BRUNO_CTX,
  });

  const { agreedAt } = yield* card(postId);

  return { postId, agreedAt: Option.getOrThrow(Option.fromNullable(agreedAt)).getTime() };
});

const dismissAgreed = (postId: string, correctionId: string) =>
  runMutator(circleChatClientMutators.dismissAgreed, {
    args: { teamId: ALL_HANDS_TEAM_ID, postId, dismissedAt: Date.now(), correctionId },
    ctx: BRUNO_CTX,
  });

describe("[zero.client] circleChat recordPhaseChange", () => {
  it.effect(
    "lets a person's status stand against older evidence and yield to newer evidence",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();

        yield* runMutator(circleChatClientMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "done",
            changeId: createId(),
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const overridden = yield* card(postId);
        const changedAt = overridden.phaseChangedAt.getTime();

        yield* applyMachinePhase({ postId, phase: "doing", evidenceAt: changedAt - 1000 });

        expect(yield* card(postId)).toMatchObject({ phase: "done", phaseSource: "person" });
        expect(yield* db.conversationStatusChange.count({ where: { postId } })).toBe(1);

        yield* applyMachinePhase({ postId, phase: "doing", evidenceAt: changedAt + 1000 });

        expect(yield* card(postId)).toMatchObject({ phase: "doing", phaseSource: "machine" });

        const history = yield* db.conversationStatusChange.findMany({
          where: { postId },
          select: { toPhase: true, source: true, actorMemberId: true },
        });

        expect(history).toHaveLength(2);
        expect(history).toEqual(
          expect.arrayContaining([
            { toPhase: "done", source: "person", actorMemberId: BRUNO_MEMBER_ID },
            { toPhase: "doing", source: "machine", actorMemberId: null },
          ]),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps Decided for conversations with a decision",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();

        yield* applyMachinePhase({ postId, phase: "decided", evidenceAt: Date.now() });
        const person = yield* runMutator(circleChatClientMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "decided",
            changeId: createId(),
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(yield* db.conversationStatusChange.count({ where: { postId } })).toBe(0);
        expect(
          Equal.equals(
            person,
            Exit.fail(
              new InvalidArgumentException({
                message: "A conversation is Decided only once it has a decision",
                argumentName: "phase",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* card(postId)).toMatchObject({ phase: "discussing" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "brings back dismissed Agreed nudges when a conversation becomes Agreed again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();

        yield* dismissAgreed(postId, createId());

        expect(
          yield* db.memberConversationNudgeDismissal.count({ where: { postId, nudge: "agreed" } }),
        ).toBe(1);
        expect(yield* card(postId)).toMatchObject({ phase: "discussing", phaseSource: "machine" });
        expect(
          yield* db.conversationStatusChange.count({ where: { postId, source: "person" } }),
        ).toBe(0);

        yield* runMutator(circleChatSystemMutators.applyStructuring, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: createId(),
            newConversations: [],
            placements: [],
            cardUpdates: [],
            phaseChanges: [
              {
                postId,
                phase: "agreed",
                changeId: createId(),
                evidenceAt: Date.now(),
                cause: "model",
              },
            ],
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* card(postId)).toMatchObject({ phase: "agreed", phaseSource: "machine" });
        expect(
          yield* db.memberConversationNudgeDismissal.count({ where: { postId, nudge: "agreed" } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the agreement and its dismissals when a Waiting on returns to Agreed",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;

        yield* structure({ postId, phase: "waiting" });
        yield* structure({ postId, phase: "agreed" });

        const returned = yield* card(postId);

        expect(returned).toMatchObject({ phase: "agreed", agreedAt: new Date(agreedAt) });
        expect(returned.phaseChangedAt.getTime()).toBeGreaterThan(agreedAt);
        expect(yield* agreedDismissals(postId)).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts a fresh agreement when a call agrees something new during the Waiting on",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;

        yield* structure({ postId, phase: "waiting" });
        yield* structure({ postId, phase: "agreed", callAgreement: true });

        const fresh = yield* card(postId);

        expect(fresh).toMatchObject({ phase: "agreed", agreedAt: fresh.phaseChangedAt });
        expect(fresh.phaseChangedAt.getTime()).toBeGreaterThan(agreedAt);
        expect(yield* agreedDismissals(postId)).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts a fresh agreement when the conversation was reopened before the Waiting on",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;

        yield* structure({ postId, phase: "discussing" });
        yield* structure({ postId, phase: "waiting" });
        yield* structure({ postId, phase: "agreed" });

        const fresh = yield* card(postId);

        expect(fresh).toMatchObject({ phase: "agreed", agreedAt: fresh.phaseChangedAt });
        expect(fresh.phaseChangedAt.getTime()).toBeGreaterThan(agreedAt);
        expect(yield* agreedDismissals(postId)).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts a fresh agreement when a newer agreed message arrives with the return",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;

        yield* structure({ postId, phase: "waiting" });

        const newerMessageId = yield* chatMessage(agreedAt + 1);

        yield* structure({ postId, phase: "agreed", agreedMessageId: newerMessageId });

        const fresh = yield* card(postId);

        expect(fresh).toMatchObject({
          phase: "agreed",
          agreedMessageId: newerMessageId,
          agreedAt: fresh.phaseChangedAt,
        });
        expect(fresh.phaseChangedAt.getTime()).toBeGreaterThan(agreedAt);
        expect(yield* agreedDismissals(postId)).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

interface AgreedUpdateOptions {
  readonly postId: string;
  readonly agreedMessageId: string;
  readonly revision?: number;
  readonly phase?: "agreed" | "waiting";
  readonly evidenceAt?: number;
}

const agreedUpdate = Effect.fn("test.agreedUpdate")(function* ({
  postId,
  agreedMessageId,
  revision,
  phase,
  evidenceAt = Date.now(),
}: AgreedUpdateOptions) {
  const current = yield* card(postId);

  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [],
      placements: [],
      cardUpdates: [
        {
          postId,
          revision: revision ?? current.revision + 1,
          agreedStatement: "Ship the pricing page on Monday",
          agreedMessageId,
          agreedEvidenceMessageIds: [agreedMessageId],
          agreedProposalScore: 0.6,
        },
      ],
      phaseChanges: Array.map(Option.toArray(Option.fromNullable(phase)), (toPhase) => ({
        postId,
        phase: toPhase,
        changeId: createId(),
        evidenceAt,
        cause: "model" as const,
      })),
    },
    ctx: BRUNO_CTX,
  });
});

const setStatus = (postId: string, phase: "agreed" | "discussing") =>
  runMutator(circleChatClientMutators.setStatus, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      phase,
      changeId: createId(),
      correctionId: createId(),
    },
    ctx: BRUNO_CTX,
  });

describe("[zero.client] circleChat status provenance", () => {
  it.effect(
    "records who or what changed the status, the room flag and the card task behind a model change",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation();
        const roomChange = createId();

        yield* runMutator(circleChatSystemMutators.applyStructuring, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: createId(),
            newConversations: [],
            placements: [],
            cardUpdates: [],
            phaseChanges: [
              {
                postId,
                phase: "waiting",
                changeId: roomChange,
                evidenceAt: Date.now(),
                cause: "model",
                waitingOnMemberIds: [],
                waitingOnRoom: true,
                provenance: {
                  cardTaskRequestKey: "card-refresh-1",
                  cardTask: "status",
                  confidence: 0.9,
                  promptVersion: "2026-10-12.2",
                  rulesVersion: "2026-10-12.2",
                },
              },
            ],
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* card(postId)).toMatchObject({ phase: "waiting", waitingOnRoom: true });
        expect(
          yield* db.conversationStatusChange.findUniqueOrThrow({ where: { id: roomChange } }),
        ).toMatchObject({
          source: "machine",
          cause: "model",
          waitingOnRoom: true,
          cardTaskRequestKey: "card-refresh-1",
          cardTask: "status",
          confidence: 0.9,
          promptVersion: "2026-10-12.2",
          rulesVersion: "2026-10-12.2",
        });

        const handSet = createId();

        yield* runMutator(circleChatClientMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "waiting",
            changeId: handSet,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* card(postId)).toMatchObject({
          phase: "waiting",
          phaseSource: "person",
          waitingOnRoom: false,
        });
        expect(
          yield* db.conversationStatusChange.findUniqueOrThrow({ where: { id: handSet } }),
        ).toMatchObject({
          source: "person",
          cause: "person",
          actorMemberId: BRUNO_MEMBER_ID,
          waitingOnRoom: false,
          cardTaskRequestKey: null,
          cardTask: null,
          confidence: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat agreed fields", () => {
  it.effect(
    "restamps agreedAt, brings back dismissed nudges and writes an Agreed to Agreed change when a new agreement replaces the one an Agreed conversation holds",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;
        const db = yield* PrismaService;
        const mondayId = yield* chatMessage(agreedAt + 1);

        yield* agreedUpdate({ postId, agreedMessageId: mondayId, phase: "agreed" });

        const replaced = yield* card(postId);

        expect(replaced).toMatchObject({
          phase: "agreed",
          agreedMessageId: mondayId,
          agreedStatement: "Ship the pricing page on Monday",
          agreedProposalScore: 0.6,
        });
        expect(replaced.agreedAt?.getTime()).toBeGreaterThan(agreedAt);
        expect(yield* agreedDismissals(postId)).toBe(0);
        expect(
          yield* db.conversationStatusChange.findMany({
            where: { postId, fromPhase: "agreed", toPhase: "agreed" },
            select: { createdAt: true },
          }),
        ).toEqual([{ createdAt: replaced.agreedAt }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "forgets the agreed statement and message when the conversation leaves Agreed, keeping agreedAt",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;

        yield* structure({ postId, phase: "discussing" });

        expect(yield* card(postId)).toMatchObject({
          phase: "discussing",
          agreedStatement: null,
          agreedMessageId: null,
          agreedEvidenceMessageIds: [],
          agreedProposalScore: null,
          agreedAt: new Date(agreedAt),
        });

        yield* setStatus(postId, "agreed");

        const personAgreed = yield* card(postId);

        expect(personAgreed).toMatchObject({ phase: "agreed", agreedMessageId: null });
        expect(personAgreed.agreedAt?.getTime()).toBeGreaterThan(agreedAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never records an agreement whose phase change a newer person-set status skipped",
    Effect.fn(
      function* () {
        const postId = yield* createConversation();
        const messageId = yield* chatMessage(Date.now() - 2 * 60_000);

        yield* setStatus(postId, "discussing");
        yield* agreedUpdate({
          postId,
          agreedMessageId: messageId,
          phase: "agreed",
          evidenceAt: Date.now() - 60_000,
        });

        expect(yield* card(postId)).toMatchObject({
          phase: "discussing",
          phaseSource: "person",
          agreedStatement: null,
          agreedMessageId: null,
          agreedAt: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the agreement and its dismissals when a person sets Agreed on a Waiting on that kept it",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;
        const before = yield* card(postId);

        yield* structure({ postId, phase: "waiting" });
        yield* setStatus(postId, "agreed");

        expect(yield* card(postId)).toMatchObject({
          phase: "agreed",
          phaseSource: "person",
          agreedMessageId: before.agreedMessageId,
          agreedAt: new Date(agreedAt),
        });
        expect(yield* agreedDismissals(postId)).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the agreement through a return when the card update carrying a new one was stale",
    Effect.fn(
      function* () {
        const { postId, agreedAt } = yield* agreedThenDismissed;
        const before = yield* card(postId);

        yield* structure({ postId, phase: "waiting" });

        const newerMessageId = yield* chatMessage(agreedAt + 1);

        yield* agreedUpdate({
          postId,
          agreedMessageId: newerMessageId,
          revision: (yield* card(postId)).revision,
          phase: "agreed",
        });

        expect(yield* card(postId)).toMatchObject({
          phase: "agreed",
          agreedMessageId: before.agreedMessageId,
          agreedAt: new Date(agreedAt),
        });
        expect(yield* agreedDismissals(postId)).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat dismissAgreed", () => {
  it.effect(
    "rejects the agreement as the person's Discussing, clearing it and hiding the caller's nudge",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* agreedConversation;
        const { agreedAt } = yield* card(postId);
        const correctionId = createId();

        yield* dismissAgreed(postId, correctionId);

        expect(yield* card(postId)).toMatchObject({
          phase: "discussing",
          phaseSource: "person",
          agreedStatement: null,
          agreedMessageId: null,
          agreedEvidenceMessageIds: [],
          agreedProposalScore: null,
          agreedAt,
        });
        expect(
          yield* db.conversationStatusChange.findUniqueOrThrow({ where: { id: correctionId } }),
        ).toMatchObject({
          fromPhase: "agreed",
          toPhase: "discussing",
          source: "person",
          cause: "person",
          actorMemberId: BRUNO_MEMBER_ID,
        });
        expect(yield* agreedDismissals(postId)).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "still lets a later, different proposal be agreed",
    Effect.fn(
      function* () {
        const postId = yield* agreedConversation;

        yield* dismissAgreed(postId, createId());

        const mondayId = yield* chatMessage(Date.now());

        yield* agreedUpdate({
          postId,
          agreedMessageId: mondayId,
          phase: "agreed",
          evidenceAt: Date.now() + 60_000,
        });

        expect(yield* card(postId)).toMatchObject({
          phase: "agreed",
          phaseSource: "machine",
          agreedMessageId: mondayId,
          agreedStatement: "Ship the pricing page on Monday",
        });
        expect(yield* agreedDismissals(postId)).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const unengagedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;
  const postId = yield* createConversation();

  yield* db.conversationCard.update({ where: { id: postId }, data: { engaged: false } });

  return postId;
});

describe("[zero.client] circleChat engaged", () => {
  it.effect(
    "marks a conversation engaged once a machine change reaches Waiting or Doing, never for Discussing or Quiet, and keeps it",
    Effect.fn(
      function* () {
        const faded = yield* unengagedConversation;
        const waiting = yield* unengagedConversation;
        const doing = yield* unengagedConversation;
        const evidenceAt = Date.now();

        yield* applyMachinePhase({ postId: faded, phase: "quiet", evidenceAt });
        yield* applyMachinePhase({
          postId: faded,
          phase: "discussing",
          evidenceAt: evidenceAt + 1,
        });
        yield* structure({ postId: waiting, phase: "waiting" });
        yield* applyMachinePhase({ postId: doing, phase: "doing", evidenceAt });
        yield* applyMachinePhase({
          postId: doing,
          phase: "discussing",
          evidenceAt: evidenceAt + 1,
        });

        expect(yield* card(faded)).toMatchObject({ phase: "discussing", engaged: false });
        expect(yield* card(waiting)).toMatchObject({ phase: "waiting", engaged: true });
        expect(yield* card(doing)).toMatchObject({ phase: "discussing", engaged: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "marks a conversation engaged when a person sets its status, even to Discussing",
    Effect.fn(
      function* () {
        const postId = yield* unengagedConversation;

        expect(yield* card(postId)).toMatchObject({ phase: "discussing", engaged: false });

        yield* runMutator(circleChatClientMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "discussing",
            changeId: createId(),
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* card(postId)).toMatchObject({
          phase: "discussing",
          phaseSource: "person",
          engaged: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
