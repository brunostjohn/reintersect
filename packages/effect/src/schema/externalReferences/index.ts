import { Array, Option, Schema } from "effect";
import { GITHUB_REFERENCE_PROVIDER, GithubReferenceDetails, GithubReferenceTarget } from "./github";
import {
  GRANOLA_REFERENCE_PROVIDER,
  GranolaReferenceDetails,
  GranolaReferenceTarget,
} from "./granola";
import { IntegrationReferenceDetails, IntegrationReferenceTarget } from "./integration";
import {
  LINEAR_REFERENCE_PROVIDER,
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
  LinearCycleDetails,
  LinearProjectDetails,
  LinearReferenceDetails,
  LinearReferenceTarget,
} from "./linear";
import { ReintersectReferenceTarget } from "./reintersect";
import { ReintersectReferenceDetails } from "./reintersectDetails";
import { WebReferenceDetails, WebReferenceTarget } from "./web";

export * from "./callSummaryTarget";
export * from "./github";
export * from "./granola";
export * from "./integration";
export * from "./linear";
export * from "./reintersect";
export * from "./reintersectCall";
export * from "./reintersectDetails";
export * from "./web";

export const EXTERNAL_REFERENCE_PROVIDERS = [
  LINEAR_REFERENCE_PROVIDER,
  GITHUB_REFERENCE_PROVIDER,
  GRANOLA_REFERENCE_PROVIDER,
] as const;

export const ExternalReferenceTarget = Schema.Union(
  LinearReferenceTarget,
  GithubReferenceTarget,
  GranolaReferenceTarget,
  WebReferenceTarget,
  ReintersectReferenceTarget,
  IntegrationReferenceTarget,
);

export type ExternalReferenceTarget = typeof ExternalReferenceTarget.Type;

export const ExternalReferenceDetails = Schema.Union(
  LinearProjectDetails,
  LinearCycleDetails,
  LinearReferenceDetails,
  GithubReferenceDetails,
  GranolaReferenceDetails,
  WebReferenceDetails,
  ReintersectReferenceDetails,
  IntegrationReferenceDetails,
);

export type ExternalReferenceDetails = typeof ExternalReferenceDetails.Type;

export const parseExternalReferenceUrl = (value: string) =>
  Option.getOrUndefined(
    Array.findFirst(EXTERNAL_REFERENCE_PROVIDERS, (provider) =>
      Option.fromNullable(provider.parseUrl(value)),
    ),
  );

export const parseExternalReferenceIdentifier = (value: string) =>
  Option.getOrUndefined(
    Array.findFirst(EXTERNAL_REFERENCE_PROVIDERS, (provider) =>
      Option.fromNullable(provider.parseIdentifier(value)),
    ),
  );

export class ExternalReferenceDisconnected extends Schema.TaggedError<ExternalReferenceDisconnected>()(
  "ExternalReferenceDisconnected",
  { message: Schema.String },
) {}
export class ExternalReferenceNotFound extends Schema.TaggedError<ExternalReferenceNotFound>()(
  "ExternalReferenceNotFound",
  { message: Schema.String },
) {}
export class ExternalReferenceWorkspaceMismatch extends Schema.TaggedError<ExternalReferenceWorkspaceMismatch>()(
  "ExternalReferenceWorkspaceMismatch",
  { message: Schema.String },
) {}
export class ExternalReferenceUnavailable extends Schema.TaggedError<ExternalReferenceUnavailable>()(
  "ExternalReferenceUnavailable",
  { message: Schema.String },
) {}
export class ExternalReferenceInvalidTarget extends Schema.TaggedError<ExternalReferenceInvalidTarget>()(
  "ExternalReferenceInvalidTarget",
  { message: Schema.String },
) {}

export class ExternalReferenceRateLimited extends Schema.TaggedError<ExternalReferenceRateLimited>()(
  "ExternalReferenceRateLimited",
  {
    message: Schema.String,
    retryAt: Schema.Number.pipe(Schema.finite(), Schema.nonNegative()),
  },
) {}

export const ExternalReferenceError = Schema.Union(
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
  ExternalReferenceDisconnected,
  ExternalReferenceNotFound,
  ExternalReferenceWorkspaceMismatch,
  ExternalReferenceUnavailable,
  ExternalReferenceInvalidTarget,
  ExternalReferenceRateLimited,
);
