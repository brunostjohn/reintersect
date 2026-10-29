import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, HashSet, Option } from "effect";
import { STORY_MAX_WRITER_RUNS } from "#stories/write/contract";
import {
  quotableMessage,
  quotedMessageIds,
  runSourceKey,
  storyRunCount,
} from "#stories/write/messageRuns";
import { STORY_MESSAGE_RUN_KIND } from "#stories/write/types";
import { opProblem } from "./problem.ts";

const runOpProblems = (ctx: StoryPassContext, at: StoryOpAt) => {
  if (at.op.kind !== "InsertMessageRun") return [];

  const quoted = quotedMessageIds(ctx.read.doc);
  const keys = Array.filter(Array.dedupe(at.op.messages), (key) => ctx.evidence.has(key));
  const quotable = Array.getSomes(Array.map(keys, (key) => quotableMessage(ctx, key)));
  const sources = Array.dedupe(
    Array.map(quotable, ({ entry, source }) => `${runSourceKey(source)}|${entry.gate ?? ""}`),
  );

  return [
    ...Array.filterMap(keys, (key) =>
      Option.liftPredicate(
        opProblem({
          kind: "runMessages",
          at,
          message: `${key} isn't a message a person wrote in a Conversation, a Circle chat or a DM, so it can't be quoted. Quote entries marked quotable.`,
        }),
        () => Option.isNone(quotableMessage(ctx, key)),
      ),
    ),
    ...Array.filterMap(quotable, ({ entry }) =>
      Option.liftPredicate(
        opProblem({
          kind: "runMessages",
          at,
          message: `${entry.key} is already quoted in the story. Quote other messages or leave the run out.`,
        }),
        () => HashSet.has(quoted, entry.provenance.ref),
      ),
    ),
    ...(sources.length > 1
      ? [
          opProblem({
            kind: "runMessages",
            at,
            message:
              "the messages come from more than one Conversation or DM. Quote messages from one place per run.",
          }),
        ]
      : []),
  ];
};

const runBudgetProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => {
  const runBlocks = HashSet.fromIterable(
    Array.filterMap(ctx.blocks, ({ blockId, kind }) =>
      Option.liftPredicate(blockId, () => kind === STORY_MESSAGE_RUN_KIND),
    ),
  );
  const deleted = Array.filter(
    ops,
    ({ op }) => op.kind === "DeleteBlock" && HashSet.has(runBlocks, op.blockId),
  ).length;
  const existing = storyRunCount(ctx.read.doc) - deleted;
  const runs = Array.filter(ops, ({ op }) => op.kind === "InsertMessageRun");

  return existing + runs.length > STORY_MAX_WRITER_RUNS
    ? Array.map(runs, (at) =>
        opProblem({
          kind: "runBudget",
          at,
          message: `the story would hold ${existing + runs.length} message runs; the limit is ${STORY_MAX_WRITER_RUNS}. Delete a run that matters less, or narrate this point without one.`,
        }),
      )
    : [];
};

export const runProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => [
  ...Array.flatMap(ops, (at) => runOpProblems(ctx, at)),
  ...runBudgetProblems(ctx, ops),
];
