import type {
  IntegrationReferenceDetails,
  IntegrationReferenceTarget,
} from "#schema/externalReferences/integration";
import type {
  AppGrantedReferenceResolution,
  IntegrationReferenceWithheldAccess,
  StaticReferenceBlock,
} from "./types";
import { Option } from "effect";
import { integrationReferenceIdentifier } from "#schema/externalReferences/integration";

interface GrantedReferenceDetailsOptions {
  readonly appId: string;
  readonly kind: string;
  readonly url: string;
  readonly resolution: AppGrantedReferenceResolution;
  readonly block: Option.Option<StaticReferenceBlock>;
}

export const grantedReferenceDetails = ({
  appId,
  kind,
  url,
  resolution,
  block,
}: GrantedReferenceDetailsOptions) => {
  const identity = { appId, kind, externalId: resolution.externalId };

  return {
    provider: "integration",
    ...identity,
    identifier: integrationReferenceIdentifier(identity),
    url,
    title: resolution.title,
    description: resolution.summary,
    access: "granted",
    summary: resolution.summary,
    visibility: resolution.visibility,
    ...(resolution.subtitle === undefined ? {} : { subtitle: resolution.subtitle }),
    ...(resolution.icon === undefined ? {} : { icon: resolution.icon }),
    ...(resolution.status === undefined ? {} : { status: resolution.status }),
    ...(resolution.updatedAt === undefined
      ? {}
      : { updatedAt: resolution.updatedAt.toISOString() }),
    ...Option.getOrElse(block, () => ({})),
  } satisfies IntegrationReferenceDetails;
};

interface WithheldReferenceDetailsOptions {
  readonly target: IntegrationReferenceTarget;
  readonly access: IntegrationReferenceWithheldAccess;
}

export const withheldReferenceDetails = ({
  target: { appId, externalId, identifier, kind, url },
  access,
}: WithheldReferenceDetailsOptions) =>
  ({
    provider: "integration",
    appId,
    kind,
    externalId,
    identifier,
    url,
    title: "",
    description: null,
    access,
  }) satisfies IntegrationReferenceDetails;

export const targetOfDetails = ({
  appId,
  externalId,
  identifier,
  kind,
  url,
}: IntegrationReferenceDetails): IntegrationReferenceTarget => ({
  provider: "integration",
  appId,
  kind,
  externalId,
  identifier,
  url,
});
