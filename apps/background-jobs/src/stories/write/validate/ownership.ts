import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryOpDrop, StoryOpKind } from "#stories/write/contract";
import type {
  StoryBlockRegion,
  StoryBlockView,
  StoryOpAt,
  StoryPassContext,
} from "#stories/write/types";
import { Array, HashMap, Match, Option, pipe } from "effect";
import { isPrivateInsert } from "#stories/write/readerSet";
import { passWrites } from "#stories/write/scope";
import { storyPassGates } from "#stories/write/simulate";
import { STORY_MESSAGE_RUN_KIND, StoryPass } from "#stories/write/types";
import { opProblem } from "./problem.ts";
import { blockById, opTargets, targetBlockIds } from "./targets.ts";

const CHANGEABLE_REGIONS: ReadonlyArray<StoryBlockRegion> = ["now", "history", "body"];

const ANCHOR_REGIONS: ReadonlyArray<StoryBlockRegion> = ["title", "body"];

const EVERY_READER = "every reader of the story";

const ANCHORED_THINGS: Partial<Record<StoryOpKind, string>> = {
  InsertChart: "charts",
  InsertMessageRun: "message runs",
};

const gateLabel = (gate: StoryGate | null) => gate ?? EVERY_READER;

const passLabel = (ctx: StoryPassContext) =>
  Array.match(storyPassGates(ctx.pass), {
    onEmpty: () => EVERY_READER,
    onNonEmpty: (gates) => Array.join(gates, ", "),
  });

const otherGateAdvice = (ctx: StoryPassContext) =>
  StoryPass.$is("Audience")(ctx.pass)
    ? "Leave it, or add the point as new material."
    : "Leave it, and don't restate its point, because it's already told.";

const isPrivatePass = (ctx: StoryPassContext) => !StoryPass.$is("Audience")(ctx.pass);

const REQUESTED_REVISABLE_KINDS: ReadonlyArray<StoryOpKind> = [
  "ReviseBlock",
  "FoldHistory",
  "DeleteBlock",
];

const offLimits = (ctx: StoryPassContext, at: StoryOpAt) => (block: StoryBlockView) =>
  Match.value(block.owner).pipe(
    Match.when("writer", () => ctx.unsettledBlockIds.has(block.blockId)),
    Match.when("person", () => true),
    Match.when(
      "requested",
      () =>
        ctx.unsettledBlockIds.has(block.blockId) ||
        Option.isNone(block.lastHumanEditAt) ||
        !Array.contains(REQUESTED_REVISABLE_KINDS, at.op.kind),
    ),
    Match.exhaustive,
  );

export const ownershipDrops = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.filterMap(ops, (at) =>
    pipe(
      opTargets(ctx, at.op).blocks,
      Array.findFirst(offLimits(ctx, at)),
      Option.map(
        ({ owner }): StoryOpDrop => ({
          opIndex: at.index,
          reason: owner === "person" ? "personBlock" : "requestedBlock",
        }),
      ),
    ),
  );

const passMessage = (ctx: StoryPassContext, at: StoryOpAt) =>
  pipe(
    Match.value(at.op.kind),
    Match.when("AddGatedNowSentence", () =>
      Option.liftPredicate(
        `this pass writes for ${EVERY_READER}, so put the point in RewriteNow.`,
        () => !isPrivatePass(ctx),
      ),
    ),
    Match.when("RewriteNow", () =>
      Option.liftPredicate(
        "this pass writes private material, so add one gated Now sentence with AddGatedNowSentence instead.",
        () => isPrivatePass(ctx),
      ),
    ),
    Match.whenOr("SetStatus", "Retitle", (kind) =>
      Option.liftPredicate(
        `${kind === "SetStatus" ? "the status" : "the title"} is visible to ${EVERY_READER}, so leave it to the audience pass.`,
        () => isPrivatePass(ctx),
      ),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const regionMessage = (at: StoryOpAt, { blockId, region, kind }: StoryBlockView) =>
  Match.value(at.op.kind).pipe(
    Match.when("FoldHistory", () =>
      Option.liftPredicate(`${blockId} isn't a History entry.`, () => region !== "history"),
    ),
    Match.when(
      () => kind === STORY_MESSAGE_RUN_KIND && at.op.kind !== "DeleteBlock",
      () =>
        Option.some(
          `${blockId} quotes people's messages, which only DeleteBlock can change. Delete it or leave it.`,
        ),
    ),
    Match.orElse(() =>
      Option.liftPredicate(
        `${blockId} is in the ${region} region, which ${at.op.kind} can't change.`,
        () => !Array.contains(CHANGEABLE_REGIONS, region),
      ),
    ),
  );

const targetProblems = (ctx: StoryPassContext, at: StoryOpAt) => {
  const { missing, blocks } = opTargets(ctx, at.op);
  const anchor =
    at.op.kind === "InsertSection" ||
    at.op.kind === "InsertChart" ||
    at.op.kind === "InsertMessageRun"
      ? [at.op.afterBlockId]
      : [];

  return [
    ...Array.map(missing, (blockId) =>
      opProblem({ kind: "unknownBlock", at, message: `${blockId} isn't in the block list.` }),
    ),
    ...Array.flatMap(anchor, (blockId) =>
      Option.match(blockById(ctx, blockId), {
        onNone: () => [
          opProblem({ kind: "unknownBlock", at, message: `${blockId} isn't in the block list.` }),
        ],
        onSome: ({ region }) =>
          Array.contains(ANCHOR_REGIONS, region)
            ? []
            : [
                opProblem({
                  kind: "wrongRegion",
                  at,
                  message: `${blockId} is in the ${region} region; insert ${ANCHORED_THINGS[at.op.kind] ?? "sections"} after the title or a body block.`,
                }),
              ],
      }),
    ),
    ...Array.filterMap(blocks, (block) =>
      Option.map(regionMessage(at, block), (message) =>
        opProblem({ kind: "wrongRegion", at, message }),
      ),
    ),
    ...Array.filterMap(blocks, ({ blockId, gate }) =>
      Option.liftPredicate(
        opProblem({
          kind: "wrongGate",
          at,
          message: `${blockId} is visible to ${gateLabel(gate)}, but this pass writes for ${passLabel(ctx)}. ${otherGateAdvice(ctx)}`,
        }),
        () => !passWrites(ctx.pass, gate),
      ),
    ),
  ];
};

const opClaims = (ctx: StoryPassContext, at: StoryOpAt) => {
  const blockClaims = (blockIds: ReadonlyArray<string>) =>
    Array.map(blockIds, (blockId) => ({
      key: `block:${blockId}`,
      conflict: (earlier: number) =>
        `${blockId} is already changed by ops[${earlier}]; make both changes in one op.`,
    }));

  return Match.value(at.op.kind).pipe(
    Match.when("RewriteNow", () => [
      { key: "now", conflict: (earlier: number) => `ops[${earlier}] already rewrites Now.` },
      ...blockClaims(Array.map(opTargets(ctx, at.op).blocks, ({ blockId }) => blockId)),
    ]),
    Match.when("AddGatedNowSentence", () => [
      {
        key: "gatedNow",
        conflict: (earlier: number) =>
          `ops[${earlier}] already adds a gated Now sentence; add at most one per update.`,
      },
    ]),
    Match.when("SetStatus", () => [
      { key: "status", conflict: (earlier: number) => `ops[${earlier}] already sets the status.` },
    ]),
    Match.when("Retitle", () => [
      {
        key: "title",
        conflict: (earlier: number) => `ops[${earlier}] already retitles the story.`,
      },
    ]),
    Match.when("InsertChart", () => [
      {
        key: "chart",
        conflict: (earlier: number) =>
          `ops[${earlier}] already inserts a chart; add at most one per update.`,
      },
    ]),
    Match.when("InsertMessageRun", () => [
      {
        key: "messageRun",
        conflict: (earlier: number) =>
          `ops[${earlier}] already quotes a message run; add at most one per update.`,
      },
    ]),
    Match.orElse(() => blockClaims(targetBlockIds(at.op))),
  );
};

const PRIVATE_INSERT_CLAIM = {
  key: "privateInsert",
  conflict: (earlier: number) =>
    `ops[${earlier}] already adds a private section, chart or message run; add at most one per private update.`,
};

const claimsOf = (ctx: StoryPassContext, at: StoryOpAt) => [
  ...opClaims(ctx, at),
  ...(isPrivatePass(ctx) && isPrivateInsert(at.op) ? [PRIVATE_INSERT_CLAIM] : []),
];

const conflictProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatten(
    Array.mapAccum(ops, HashMap.empty<string, number>(), (claimed, at) => {
      const claims = claimsOf(ctx, at);
      const problems = Array.filterMap(claims, ({ key, conflict }) =>
        Option.map(HashMap.get(claimed, key), (earlier) =>
          opProblem({ kind: "conflictingOps", at, message: conflict(earlier) }),
        ),
      );
      const next = Array.reduce(claims, claimed, (taken, { key }) =>
        HashMap.has(taken, key) ? taken : HashMap.set(taken, key, at.index),
      );

      return [next, problems];
    })[1],
  );

export const ownershipProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => [
  ...Array.flatMap(ops, (at) =>
    Option.match(passMessage(ctx, at), {
      onNone: () => targetProblems(ctx, at),
      onSome: (message) => [opProblem({ kind: "wrongPass", at, message })],
    }),
  ),
  ...conflictProblems(ctx, ops),
];
