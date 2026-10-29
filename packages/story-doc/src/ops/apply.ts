import type { StoryAgentOp, StoryOpResult, StoryWriteRequest } from "./schema.ts";
import type { StoryStreamOp } from "./stream.ts";
import type {
  ApplyWriteOptions,
  OpChange,
  OpContext,
  OpOutcome,
  StoryStreamState,
  StoryStreams,
} from "./types.ts";
import { Transform } from "@tiptap/pm/transform";
import { Array, Either, Match, Option, pipe } from "effect";
import { absorbStory } from "./absorb.ts";
import { deleteBlock, insertBlocks, moveBlock, replaceBlock } from "./blocks.ts";
import { gateContent, insertInline } from "./inline.ts";
import { blockIdOf } from "./locate.ts";
import { purgeEvidence } from "./purge.ts";
import { revertWrite } from "./revert.ts";
import { replaceSegments } from "./rewrite.ts";
import { cancelStream, commitStream, streamStateAfter, streamText } from "./stream.ts";
import { initStory, setTitle } from "./title.ts";
import { ungateContent } from "./ungate.ts";

interface NextStreamsOptions {
  readonly streams: StoryStreams;
  readonly op: StoryAgentOp;
  readonly now: number;
}

const applyOp = (context: OpContext, op: StoryAgentOp): OpOutcome =>
  Match.valueTags(op, {
    insertBlocks: (each) => insertBlocks(context, each),
    replaceBlock: (each) => replaceBlock(context, each),
    replaceSegments: (each) => replaceSegments(context, each),
    deleteBlock: (each) => deleteBlock(context, each),
    moveBlock: (each) => moveBlock(context, each),
    insertInline: (each) => insertInline(context, each),
    setTitle: (each) => setTitle(context, each),
    streamText: (each) => streamText(context, each),
    commitStream: (each) => commitStream(context, each),
    cancelStream: (each) => cancelStream(context, each),
    revertWrite: (each) => revertWrite(context, each),
    gateContent: (each) => gateContent(context, each),
    ungateContent: (each) => ungateContent(context, each),
    absorbStory: (each) => absorbStory(context, each),
    initStory: (each) => initStory(context, each),
    purgeEvidence: (each) => purgeEvidence(context, each),
  });

const allowedByOrigin = (request: StoryWriteRequest) => {
  const purgesOnly = Array.every(request.ops, (op) => op._tag === "purgeEvidence");

  return (op: StoryAgentOp) =>
    request.origin.kind === "purge" ? purgesOnly : op._tag !== "purgeEvidence";
};

const isStreamOp = (op: StoryAgentOp): op is StoryStreamOp =>
  op._tag === "streamText" || op._tag === "commitStream" || op._tag === "cancelStream";

const nextStreams = ({ streams, op, now }: NextStreamsOptions): StoryStreams =>
  Option.match(Option.liftPredicate(op, isStreamOp), {
    onNone: () => streams,
    onSome: (streamOp) =>
      new Map<string, StoryStreamState>([
        ...streams,
        [
          streamOp.streamId,
          streamStateAfter({
            op: streamOp,
            previous: Option.fromNullable(streams.get(streamOp.streamId)),
            now,
          }),
        ],
      ]),
  });

const blockIdsOf = (change: OpChange) =>
  Array.dedupe(Array.filterMap([...change.before, ...change.after], blockIdOf));

const appliedResult = (opIndex: number, change: OpChange): StoryOpResult => ({
  _tag: "applied",
  opIndex,
  blockIds: blockIdsOf(change),
  before: Array.map(change.before, (node) => node.toJSON()),
  after: Array.map(change.after, (node) => node.toJSON()),
  inverse: change.inverse,
});

export const applyWrite = (
  tr: Transform,
  request: StoryWriteRequest,
  options: ApplyWriteOptions,
) => {
  const allowed = allowedByOrigin(request);
  const [streams, results] = Array.mapAccum(
    request.ops,
    options.streams,
    (current, op, opIndex) => {
      const context = {
        scratch: new Transform(tr.doc),
        origin: request.origin,
        options: { ...options, streams: current },
      };
      const outcome = pipe(
        Either.liftPredicate(op, allowed, () => "invalidContent" as const),
        Either.flatMap((each) => applyOp(context, each)),
        Either.filterOrLeft(
          () => Either.isRight(Either.try(() => context.scratch.doc.check())),
          () => "invalidContent" as const,
        ),
      );

      return Either.match(outcome, {
        onLeft: (reason): readonly [StoryStreams, StoryOpResult] => [
          current,
          { _tag: "rejected", opIndex, reason },
        ],
        onRight: (change): readonly [StoryStreams, StoryOpResult] => {
          Array.forEach(context.scratch.steps, (step) => tr.step(step));

          return [
            nextStreams({ streams: current, op, now: options.now }),
            appliedResult(opIndex, change),
          ];
        },
      });
    },
  );

  return { results, streams };
};
