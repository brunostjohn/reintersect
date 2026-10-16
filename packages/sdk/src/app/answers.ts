import type { ReintersectChild } from "@reintersect/jsx";
import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type { AnyBlockDef } from "./blockBase";
import type { Defer, DeferOptions, DeferredTask, InvocationDeferred } from "./invocationTypes";
import { isReintersectElement } from "@reintersect/jsx/internal";
import { Fragment } from "@reintersect/jsx/jsx-runtime";
import { Effect, Option, Predicate, Schema } from "effect";
import { BLOCK_ELEMENT } from "#components/element";
import { prepareReplyDocument } from "#document";
import { ReintersectSdkInvalidInputError, reintersectSdkErrorFields } from "#errors";
import { NoticeSchema, wireNotice } from "./outcomes";

const DEFERRED_KEY = "~reintersect/deferred";

export const AnswerSchema = Schema.Struct({
  visibility: Schema.optional(Schema.Literal("public", "private")),
  content: Schema.optional(Schema.Unknown),
  block: Schema.optional(Schema.Unknown),
  notice: Schema.optional(NoticeSchema),
});

export type DecodedAnswer = typeof AnswerSchema.Type;

export interface AnswerBlock {
  readonly type: string;
  readonly props: unknown;
}

export const deferredOf = (
  run: (() => unknown) | undefined,
  options: DeferOptions = {},
): InvocationDeferred => ({
  [DEFERRED_KEY]: { run, visibility: options.visibility ?? "private" },
});

export const defer: Defer = (task, options) => deferredOf(task, options);

export const deferredTaskOf = (value: unknown) =>
  Option.liftPredicate(value, Predicate.hasProperty(DEFERRED_KEY)).pipe(
    Option.flatMap((deferred) =>
      Option.liftPredicate(
        deferred[DEFERRED_KEY],
        (task): task is DeferredTask => Predicate.isRecord(task) && "run" in task,
      ),
    ),
  );

const isBlockDef = (value: unknown): value is AnyBlockDef =>
  Predicate.isFunction(value) &&
  Predicate.hasProperty(value, "~kind") &&
  value["~kind"] === "block";

const isAnswerChild = (value: unknown): value is ReintersectChild =>
  value === null ||
  globalThis.Array.isArray(value) ||
  isReintersectElement(value) ||
  ["boolean", "number", "string", "undefined"].includes(typeof value);

const InsertCarrierSchema = Schema.Struct({
  "~reintersect/blockInsert": Schema.Struct({ type: Schema.String, props: Schema.Unknown }),
});

const ComponentBlockSchema = Schema.Struct({
  kind: Schema.Literal("component"),
  properties: Schema.Unknown,
  type: Schema.declare(isBlockDef),
});

const CatalogBlockSchema = Schema.Struct({
  kind: Schema.Literal("catalog"),
  name: Schema.Literal(BLOCK_ELEMENT),
  properties: Schema.Struct({ type: Schema.String, props: Schema.Unknown }),
});

export const answerBlockOf = (value: unknown): Option.Option<AnswerBlock> =>
  Option.firstSomeOf([
    Option.map(
      Schema.decodeUnknownOption(InsertCarrierSchema)(value),
      (carrier) => carrier["~reintersect/blockInsert"],
    ),
    Option.map(Schema.decodeUnknownOption(ComponentBlockSchema)(value), (element) => ({
      type: element.type.type,
      props: element.properties,
    })),
    Option.map(
      Schema.decodeUnknownOption(CatalogBlockSchema)(value),
      (element) => element.properties,
    ),
  ]);

const invalidAnswer = (message: string, field: string) =>
  new ReintersectSdkInvalidInputError({ ...reintersectSdkErrorFields(message, [field]) });

export const answerBlockOrFail = (value: unknown) =>
  Option.match(answerBlockOf(value), {
    onNone: () =>
      Effect.fail(
        invalidAnswer("The answer block must come from Block.insert(…) or block JSX.", "block"),
      ),
    onSome: (block) => Effect.succeed(block),
  });

const uploadRefused = () =>
  invalidAnswer("Answers cannot upload files; link to them instead.", "content");

const answerElement = (content: ReintersectChild) =>
  isReintersectElement(content) ? content : Fragment({ children: content });

const answerDocument = (content: unknown, family: ReintersectRenderFamily) =>
  Effect.succeed(content).pipe(
    Effect.filterOrFail(isAnswerChild, () =>
      invalidAnswer("The answer content must be JSX.", "content"),
    ),
    Effect.flatMap((child) =>
      prepareReplyDocument(answerElement(child), {
        family,
        upload: () => Effect.fail(uploadRefused()),
      }),
    ),
    Effect.catchTag("ReintersectSdkUnreadableAssetSourceError", () => Effect.fail(uploadRefused())),
  );

export interface WireAnswerOptions<B, E, R> {
  readonly answer: DecodedAnswer;
  readonly family: ReintersectRenderFamily;
  readonly block: (block: AnswerBlock) => Effect.Effect<B, E, R>;
}

export const wireAnswer = Effect.fn("ReintersectApp.wireAnswer")(function* <B, E, R>({
  answer,
  family,
  block,
}: WireAnswerOptions<B, E, R>) {
  const content = yield* Effect.transposeMapOption(Option.fromNullable(answer.content), (value) =>
    answerDocument(value, family),
  );
  const placed = yield* Effect.transposeMapOption(Option.fromNullable(answer.block), (value) =>
    Effect.flatMap(answerBlockOrFail(value), block),
  );

  return {
    visibility: answer.visibility ?? "public",
    ...Option.match(content, { onNone: () => ({}), onSome: (document) => ({ content: document }) }),
    ...Option.match(placed, { onNone: () => ({}), onSome: (value) => ({ block: value }) }),
    ...(answer.notice === undefined ? {} : { notice: wireNotice(answer.notice) }),
  };
});
