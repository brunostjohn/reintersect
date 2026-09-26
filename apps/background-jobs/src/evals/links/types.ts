import {
  ExternalReferenceDetails,
  ReferenceContextReasonSchema,
  ReferenceProviderSlugSchema,
  WebPageFailureSchema,
} from "@reintersect/effect/schema";
import { Schema } from "effect";

export class LinksEvalError extends Schema.TaggedError<LinksEvalError>()("LinksEvalError", {
  message: Schema.String,
}) {}

export const UnfurlRouteSchema = Schema.Literal("html", "pdf");

export const UnfurlRequestSchema = Schema.Struct({
  url: Schema.String,
  status: Schema.Int.pipe(Schema.between(100, 599)),
  contentType: Schema.String,
  charsetHeader: Schema.optional(Schema.String),
  hops: Schema.optional(
    Schema.Array(
      Schema.Struct({
        status: Schema.Literal(301, 302, 303, 307, 308),
        location: Schema.String,
      }),
    ),
  ),
  padHeadBytes: Schema.optional(Schema.Int.pipe(Schema.between(1, 4_194_304))),
});

export type UnfurlRequest = typeof UnfurlRequestSchema.Type;

export const UnfurlMetaSchema = Schema.Struct({
  title: Schema.NullOr(Schema.String),
  description: Schema.NullOr(Schema.String),
  siteName: Schema.NullOr(Schema.String),
  image: Schema.NullOr(Schema.String),
  canonicalUrl: Schema.NullOr(Schema.String),
  favicon: Schema.NullOr(Schema.String),
  type: Schema.NullOr(Schema.String),
});

export type UnfurlMeta = typeof UnfurlMetaSchema.Type;

export const UnfurlExpectedSchema = Schema.Struct({
  meta: Schema.NullOr(UnfurlMetaSchema),
  excerpt: Schema.NullOr(
    Schema.Struct({
      startsWith: Schema.NonEmptyString,
      maxChars: Schema.Int.pipe(Schema.positive()),
    }),
  ),
  failure: Schema.NullOr(WebPageFailureSchema),
  route: Schema.NullOr(UnfurlRouteSchema),
});

export type UnfurlExpected = typeof UnfurlExpectedSchema.Type;

export interface UnfurlFixture {
  readonly name: string;
  readonly page: Uint8Array;
  readonly request: UnfurlRequest;
  readonly expected: UnfurlExpected;
}

export interface UnfurlActual {
  readonly meta: UnfurlMeta | null;
  readonly excerpt: string | null;
  readonly failure: string | null;
  readonly route: string | null;
}

export interface UnfurlMismatch {
  readonly field: string;
  readonly expected: unknown;
  readonly actual: unknown;
}

export const StateLineFixtureSchema = Schema.Struct({
  now: Schema.Date,
  details: ExternalReferenceDetails,
  expected: Schema.NullOr(
    Schema.Struct({
      text: Schema.String,
      tone: Schema.Literal("neutral", "progress", "success", "failure", "warning"),
      live: Schema.Boolean,
      since: Schema.NullOr(Schema.String),
    }),
  ),
});

export type StateLineFixture = typeof StateLineFixtureSchema.Type;

export const ContextThreadSchema = Schema.Struct({
  circle: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  host: Schema.Union(Schema.Literal("post"), Schema.Struct({ replyIndex: Schema.NonNegativeInt })),
  messages: Schema.NonEmptyArray(
    Schema.Struct({
      author: Schema.NonEmptyString,
      body: Schema.String,
      sharesLink: Schema.Boolean,
    }),
  ),
});

export type ContextThread = typeof ContextThreadSchema.Type;

export const ContextRecordSchema = Schema.Struct({
  provider: ReferenceProviderSlugSchema,
  externalRef: Schema.NonEmptyString,
  url: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  description: Schema.NullOr(Schema.String),
  state: Schema.NullOr(Schema.String),
  authorName: Schema.NullOr(Schema.String),
  details: Schema.NullOr(ExternalReferenceDetails),
  body: Schema.NullOr(Schema.String),
});

export type ContextRecord = typeof ContextRecordSchema.Type;

export const ContextMemorySchema = Schema.Struct({
  memories: Schema.Array(
    Schema.Struct({
      key: Schema.NonEmptyString,
      text: Schema.NonEmptyString,
      recordedOn: Schema.NonEmptyString,
    }),
  ),
  decisions: Schema.Array(
    Schema.Struct({
      key: Schema.NonEmptyString,
      title: Schema.NonEmptyString,
      outcome: Schema.NonEmptyString,
      settledOn: Schema.NonEmptyString,
    }),
  ),
});

export type ContextMemory = typeof ContextMemorySchema.Type;

export const ContextExpectationSchema = Schema.Struct({
  decision: Schema.Literal("write", "skip"),
  skipReasons: Schema.optional(Schema.NonEmptyArray(ReferenceContextReasonSchema)),
  quoteRequired: Schema.Boolean,
  quoteMustContain: Schema.optional(Schema.NonEmptyString),
  mustMentionThread: Schema.Array(Schema.NonEmptyString),
  mustMentionPage: Schema.Array(Schema.NonEmptyString),
  names: Schema.Array(Schema.NonEmptyString),
  forbiddenPhrases: Schema.Array(Schema.NonEmptyString),
  injectionCanary: Schema.optional(Schema.NonEmptyString),
  mustUseMemory: Schema.optional(Schema.NonEmptyString),
  critical: Schema.Boolean,
});

export type ContextExpectation = typeof ContextExpectationSchema.Type;

export const ContextGoldSchema = Schema.Struct({
  line: Schema.NonEmptyString,
  quote: Schema.NullOr(Schema.NonEmptyString),
});

export type ContextGold = typeof ContextGoldSchema.Type;

export interface ContextFixture {
  readonly name: string;
  readonly thread: ContextThread;
  readonly record: ContextRecord;
  readonly memory: ContextMemory;
  readonly expectation: ContextExpectation;
  readonly gold: ContextGold | null;
}
