import type { ModelProvider } from "@reintersect/database";
import type { TextStreamPart, ToolSet } from "ai";
import { classifyHarnessFailure } from "@reintersect/effect/ai/harness";
import { AiGenerationError } from "@reintersect/effect/errors";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Match, Option, Schema, Stream } from "effect";
import { omitHarnessInlineMedia } from "./harnessInlineMedia";
import { presentHarnessQuestions } from "./harnessQuestionStream";
import { redactHarnessParts } from "./harnessRedaction";
import { observeHarnessBuiltinToolSpans } from "./harnessToolSpans";

export type HarnessStreamPart = TextStreamPart<ToolSet>;

type Settled = readonly [boolean, ReadonlyArray<HarnessStreamPart>];

const COMPACTION_TOOL_NAME = "compaction";

const TODO_TOOL_NAMES = ["TodoWrite", "update_plan"] as const;

const UNCLOSED_STEP_ERROR = "received terminal finish with unclosed step content";

const ErrorMessage = Schema.Struct({ message: Schema.String });

const isUnclosedStepError = (error: unknown) =>
  Option.exists(Schema.decodeUnknownOption(ErrorMessage)(error), ({ message }) =>
    message.includes(UNCLOSED_STEP_ERROR),
  );

const settlePart = (compacted: boolean, part: HarnessStreamPart): Settled =>
  Match.value(part).pipe(
    Match.when(
      { type: "tool-result", toolName: COMPACTION_TOOL_NAME, dynamic: true },
      (result): Settled => [true, [result]],
    ),
    Match.when(
      { type: "error" },
      (failure): Settled => [
        compacted,
        compacted && isUnclosedStepError(failure.error) ? [] : [failure],
      ],
    ),
    Match.orElse((): Settled => [compacted, [part]]),
  );

export const settleCompactionTurn = <E, R>(stream: Stream.Stream<HarnessStreamPart, E, R>) =>
  stream.pipe(Stream.mapAccum(false, settlePart), Stream.flattenIterables);

type HeldStepStart = Option.Option<HarnessStreamPart>;

type Released = readonly [HeldStepStart, ReadonlyArray<HarnessStreamPart>];

const releaseStepStart = (held: HeldStepStart, next: Option.Option<HarnessStreamPart>): Released =>
  Option.match(next, {
    onNone: (): Released => [Option.none(), Option.toArray(held)],
    onSome: (part) =>
      Match.value(part).pipe(
        Match.when(
          { type: "start-step" },
          (): Released => [Option.some(part), Option.toArray(held)],
        ),
        Match.when({ type: "raw" }, (): Released => [held, [part]]),
        Match.orElse((): Released => [Option.none(), [...Option.toArray(held), part]]),
      ),
  });

export const raiseRawAboveStepStart = <E, R>(stream: Stream.Stream<HarnessStreamPart, E, R>) =>
  stream.pipe(
    Stream.map(Option.some),
    Stream.concat(Stream.make(Option.none<HarnessStreamPart>())),
    Stream.mapAccum(Option.none<HarnessStreamPart>(), releaseStepStart),
    Stream.flattenIterables,
  );

export interface HarnessSideChannels<RRaw, RCompaction, RTodos> {
  readonly onRaw: (rawValue: unknown) => Effect.Effect<unknown, unknown, RRaw>;
  readonly onCompaction: (output: unknown) => Effect.Effect<unknown, unknown, RCompaction>;
  readonly onTodos: (input: unknown) => Effect.Effect<unknown, unknown, RTodos>;
}

const isCompactionPart = (part: HarnessStreamPart) =>
  (part.type === "tool-call" || part.type === "tool-result" || part.type === "tool-error") &&
  part.toolName === COMPACTION_TOOL_NAME &&
  part.dynamic === true;

export const routeHarnessSideChannels =
  <RRaw, RCompaction, RTodos>({
    onRaw,
    onCompaction,
    onTodos,
  }: HarnessSideChannels<RRaw, RCompaction, RTodos>) =>
  <E, R>(stream: Stream.Stream<HarnessStreamPart, E, R>) =>
    stream.pipe(
      Stream.tap((part) =>
        Match.value(part).pipe(
          Match.withReturnType<Effect.Effect<unknown, unknown, RRaw | RCompaction | RTodos>>(),
          Match.when({ type: "raw" }, ({ rawValue }) => onRaw(rawValue)),
          Match.when(
            { type: "tool-result", toolName: COMPACTION_TOOL_NAME, dynamic: true },
            ({ output }) => onCompaction(output),
          ),
          Match.when({ type: "tool-call", toolName: Match.is(...TODO_TOOL_NAMES) }, ({ input }) =>
            onTodos(input),
          ),
          Match.orElse(() => Effect.void),
          logAndIgnoreFailure({
            label: "A harness side channel failed",
            context: { partType: part.type },
          }),
        ),
      ),
      Stream.filter((part) => part.type !== "raw" && !isCompactionPart(part)),
    );

export const failOnHarnessErrors =
  (provider: ModelProvider) =>
  <E, R>(stream: Stream.Stream<HarnessStreamPart, E, R>) =>
    Stream.mapEffect(stream, (part) =>
      part.type === "error"
        ? Effect.fail(
            new AiGenerationError({
              cause: classifyHarnessFailure({ error: part.error, provider }),
            }),
          )
        : Effect.succeed(part),
    );

export interface HarnessUIStreamOptions<E, R, RRaw, RCompaction, RTodos>
  extends HarnessSideChannels<RRaw, RCompaction, RTodos> {
  readonly stream: Stream.Stream<HarnessStreamPart, E, R>;
  readonly provider: ModelProvider;
  readonly secrets: ReadonlyArray<string>;
}

export const harnessUIStream = <E, R, RRaw, RCompaction, RTodos>({
  stream,
  provider,
  secrets,
  ...sideChannels
}: HarnessUIStreamOptions<E, R, RRaw, RCompaction, RTodos>) =>
  stream.pipe(
    omitHarnessInlineMedia,
    redactHarnessParts(secrets),
    settleCompactionTurn,
    raiseRawAboveStepStart,
    routeHarnessSideChannels(sideChannels),
    observeHarnessBuiltinToolSpans,
    presentHarnessQuestions,
    failOnHarnessErrors(provider),
  );
