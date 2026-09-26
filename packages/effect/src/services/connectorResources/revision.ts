import { createHash } from "node:crypto";
import { Option } from "effect";
import {
  connectorResourceDetailsOf,
  connectorResourceStateOf,
} from "#schema/connectorResourceProjection";

export const REFERENCE_CONTEXT_REVISION_VERSION = 1;

export interface ReferenceContextRevisionOptions {
  readonly title: string;
  readonly description: string;
  readonly state: string | null;
  readonly details: unknown;
  readonly bodyRevision: string | null;
}

const stateToken = ({ details, state }: ReferenceContextRevisionOptions) =>
  Option.match(
    Option.filter(
      connectorResourceDetailsOf(details),
      (decoded) => decoded._tag === "github" && (decoded.kind === "run" || decoded.kind === "job"),
    ),
    {
      onNone: () => state,
      onSome: () => `terminal:${connectorResourceStateOf({ details, state }).terminal}`,
    },
  );

export const referenceContextRevision = (options: ReferenceContextRevisionOptions) =>
  createHash("sha1")
    .update(
      JSON.stringify([
        REFERENCE_CONTEXT_REVISION_VERSION,
        options.title,
        options.description,
        stateToken(options),
        options.bodyRevision,
      ]),
    )
    .digest("hex");
