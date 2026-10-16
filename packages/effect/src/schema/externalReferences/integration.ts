import type { ReintersectJsonObject } from "@reintersect/api/schemas";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps/primitives";
import { Option, Schema } from "effect";
import { LinkUrlSchema, parseLinkUrl } from "#links/index";
import { ExternalReferenceDisplayFields } from "./common";

const INTEGRATION_REFERENCE_EXTERNAL_ID_MAX_LENGTH = 200;

const INTEGRATION_REFERENCE_SUMMARY_MAX_LENGTH = 280;

const INTEGRATION_REFERENCE_IDENTIFIER = /^([A-Za-z0-9_-]{1,128}):([a-z0-9-]{1,48}):(.+)$/su;

const INTEGRATION_REFERENCE_REF = /^integration:(.+)$/su;

export interface IntegrationReferenceIdentity {
  readonly appId: string;
  readonly kind: string;
  readonly externalId: string;
}

export const integrationReferenceIdentifier = ({
  appId,
  externalId,
  kind,
}: IntegrationReferenceIdentity) => `${appId}:${kind}:${externalId}`;

export const parseIntegrationReferenceIdentifier = (identifier: string) =>
  Option.fromNullable(INTEGRATION_REFERENCE_IDENTIFIER.exec(identifier)).pipe(
    Option.filter((match) => match[3].length <= INTEGRATION_REFERENCE_EXTERNAL_ID_MAX_LENGTH),
    Option.map(
      (match): IntegrationReferenceIdentity => ({
        appId: match[1],
        kind: match[2],
        externalId: match[3],
      }),
    ),
  );

export const integrationRef = (identifier: string) => `integration:${identifier}`;

export const parseIntegrationRef = (externalRef: string) =>
  Option.flatMap(Option.fromNullable(INTEGRATION_REFERENCE_REF.exec(externalRef)), (match) =>
    parseIntegrationReferenceIdentifier(match[1]),
  );

export const isIntegrationReferenceUrl = (value: string) =>
  Option.exists(parseLinkUrl(value), (url) => url.protocol === "https:");

export interface IntegrationReferenceAddress {
  readonly identifier: string;
  readonly url: string;
}

export const integrationReferenceTargetOf = ({ identifier, url }: IntegrationReferenceAddress) =>
  Option.getOrUndefined(
    Option.map(
      Option.filter(parseIntegrationReferenceIdentifier(identifier), () =>
        isIntegrationReferenceUrl(url),
      ),
      (identity) => ({ provider: "integration" as const, ...identity, identifier, url }),
    ),
  );

const IntegrationAppId = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,128}$/u));

const IntegrationReferenceKind = Schema.String.pipe(Schema.pattern(/^[a-z0-9-]{1,48}$/u));

const IntegrationExternalId = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(INTEGRATION_REFERENCE_EXTERNAL_ID_MAX_LENGTH),
);

const IntegrationReferenceUrl = LinkUrlSchema.pipe(Schema.filter(isIntegrationReferenceUrl));

const IntegrationIdentityFields = {
  provider: Schema.Literal("integration"),
  appId: IntegrationAppId,
  kind: IntegrationReferenceKind,
  externalId: IntegrationExternalId,
};

interface IntegrationAddressedIdentity extends IntegrationReferenceIdentity {
  readonly identifier: string;
}

const matchesIntegrationIdentifier = ({ identifier, ...identity }: IntegrationAddressedIdentity) =>
  identifier === integrationReferenceIdentifier(identity);

export const IntegrationReferenceTarget = Schema.Struct({
  ...IntegrationIdentityFields,
  identifier: Schema.String,
  url: IntegrationReferenceUrl,
}).pipe(Schema.filter(matchesIntegrationIdentifier));

export type IntegrationReferenceTarget = typeof IntegrationReferenceTarget.Type;

export const IntegrationReferenceAccessSchema = Schema.Literal(
  "granted",
  "unauthorized",
  "forbidden",
  "notFound",
);

export type IntegrationReferenceAccess = typeof IntegrationReferenceAccessSchema.Type;

export const IntegrationReferenceStatusStateSchema = Schema.Literal(
  "neutral",
  "queued",
  "running",
  "success",
  "warning",
  "failure",
  "done",
  "cancelled",
  "skipped",
  "blocked",
);

export type IntegrationReferenceStatusState = typeof IntegrationReferenceStatusStateSchema.Type;

export const IntegrationReferenceStatus = Schema.Struct({
  state: IntegrationReferenceStatusStateSchema,
  label: Schema.String.pipe(Schema.maxLength(60)),
});

export type IntegrationReferenceStatus = typeof IntegrationReferenceStatus.Type;

export type IntegrationReferenceBlock = {
  readonly type: "uiBlock";
  readonly attrs: ReintersectJsonObject;
  readonly content: ReadonlyArray<ReintersectJsonObject>;
};

export const IntegrationReferenceBlock: Schema.Schema<IntegrationReferenceBlock> = Schema.Struct({
  type: Schema.Literal("uiBlock"),
  attrs: ReintersectAppJsonObjectSchema,
  content: Schema.Array(ReintersectAppJsonObjectSchema),
});

export const IntegrationReferenceVisibilitySchema = Schema.Literal("public", "restricted");

export type IntegrationReferenceVisibility = typeof IntegrationReferenceVisibilitySchema.Type;

export const IntegrationReferencePresentationFields = {
  subtitle: Schema.optional(Schema.String.pipe(Schema.maxLength(200))),
  icon: Schema.optional(Schema.String.pipe(Schema.pattern(/^[a-z0-9-]{1,64}$/u))),
  status: Schema.optional(IntegrationReferenceStatus),
  updatedAt: Schema.optional(Schema.String.pipe(Schema.maxLength(64))),
  block: Schema.optional(IntegrationReferenceBlock),
  blockText: Schema.optional(Schema.String.pipe(Schema.maxLength(20_000))),
  revision: Schema.optional(Schema.Number.pipe(Schema.int(), Schema.nonNegative())),
  visibility: Schema.optional(IntegrationReferenceVisibilitySchema),
};

export const IntegrationGrantedReferenceDetails = Schema.Struct({
  ...IntegrationIdentityFields,
  ...ExternalReferenceDisplayFields,
  ...IntegrationReferencePresentationFields,
  access: Schema.Literal("granted"),
  summary: Schema.String.pipe(Schema.maxLength(INTEGRATION_REFERENCE_SUMMARY_MAX_LENGTH)),
});

export const IntegrationWithheldReferenceDetails = Schema.Struct({
  ...IntegrationIdentityFields,
  ...ExternalReferenceDisplayFields,
  access: Schema.Literal("unauthorized", "forbidden", "notFound"),
});

export const IntegrationReferenceDetails = Schema.Union(
  IntegrationGrantedReferenceDetails,
  IntegrationWithheldReferenceDetails,
);

export type IntegrationReferenceDetails = typeof IntegrationReferenceDetails.Type;
