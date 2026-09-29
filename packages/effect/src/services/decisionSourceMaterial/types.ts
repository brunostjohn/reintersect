import type { ConnectorResourceLink } from "#schema/connectorEvents";
import type { ExternalReferenceTarget, WebReferenceTarget } from "#schema/externalReferences/index";
import { Schema } from "effect";

export const SOURCE_MATERIAL_PART_KINDS = ["body", "comment", "summary", "transcript"] as const;

export type SourceMaterialPartKind = (typeof SOURCE_MATERIAL_PART_KINDS)[number];

export interface SourceMaterialPart {
  readonly partId: string;
  readonly kind: SourceMaterialPartKind;
  readonly author: string | null;
  readonly bot: boolean;
  readonly url: string | null;
  readonly text: string;
  readonly truncated?: boolean;
  readonly createdAt: string | null;
}

export interface SourceMaterial {
  readonly canonicalLink?: ConnectorResourceLink;
  readonly parts: readonly SourceMaterialPart[];
  readonly omittedKinds: readonly SourceMaterialPartKind[];
}

export interface ReadSourceMaterialOptions {
  readonly orgId: string;
  readonly target: ExternalReferenceTarget;
}

export interface ReadWebSourceMaterialOptions {
  readonly orgId: string;
  readonly target: WebReferenceTarget;
}

export class SourceMaterialUnsupported extends Schema.TaggedError<SourceMaterialUnsupported>()(
  "SourceMaterialUnsupported",
  { provider: Schema.String, kind: Schema.String },
) {}

export class SourceMaterialUnavailable extends Schema.TaggedError<SourceMaterialUnavailable>()(
  "SourceMaterialUnavailable",
  { reason: Schema.Literal("pending", "provider_error", "gone", "empty") },
) {}

const nonEmpty = (value: string | null | undefined) => {
  const text = value?.trim() ?? "";

  return text.length === 0 ? null : text;
};

export const sourceMaterialText = nonEmpty;

const HTML_COMMENT = /<!--[\s\S]*?-->/g;

export const sourceMaterialBody = (value: string | null | undefined) =>
  nonEmpty(value?.replace(HTML_COMMENT, ""));
