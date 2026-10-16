import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type { IntegrationWithheldAccess } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { parseIntegrationReferenceIdentifier } from "@reintersect/effect/schema/externalReferences";
import { Option, Schema } from "effect";
import { LUCIDE_ICON_NAMES } from "#isomorphic/blockUi/index.ts";
import { webReferenceDisplayUrl } from "#isomorphic/externalReference/attrs.ts";

export const isLucideIconName = Schema.is(Schema.Literal(...LUCIDE_ICON_NAMES));

export const WITHHELD_CHIP_LABELS = {
  notFound: m.integration_references_chip_not_found,
  forbidden: m.integration_references_chip_forbidden,
  unauthorized: m.integration_references_chip_unauthorized,
} as const satisfies { readonly [Access in IntegrationWithheldAccess]: () => string };

export const integrationDetailsOf = (details: ExternalReferenceDetails | undefined) =>
  details?.provider === "integration" ? details : undefined;

export const grantedDetailsOf = (details: ExternalReferenceDetails | undefined) => {
  const integration = integrationDetailsOf(details);

  return integration?.access === "granted" ? integration : undefined;
};

export const integrationAppIdOf = (identifier: string) =>
  Option.getOrUndefined(
    Option.map(parseIntegrationReferenceIdentifier(identifier), ({ appId }) => appId),
  );

export const integrationKindLabel = (identifier: string) =>
  Option.match(parseIntegrationReferenceIdentifier(identifier), {
    onNone: () => m.integration_references_type_fallback(),
    onSome: ({ kind }) => kind.replace(/-/gu, " "),
  });

export const integrationDisplayTitle = (details: IntegrationReferenceDetails) =>
  (details.access === "granted" ? details.title.trim() : "") || webReferenceDisplayUrl(details.url);

export const integrationUpdatedAt = (value: string | undefined) =>
  Option.getOrUndefined(
    Option.filter(
      Option.map(Option.fromNullable(value), (text) => new Date(text)),
      (date) => !Number.isNaN(date.getTime()),
    ),
  );
