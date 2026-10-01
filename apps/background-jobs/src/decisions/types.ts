import type { Prisma } from "@reintersect/database";
import type {
  DecisionExternalResourceReference,
  DecisionResourceUnavailableReason,
} from "@reintersect/decisions";
import type { ConnectorResourceLink, ExternalReferenceTarget } from "@reintersect/effect/schema";
import type { SourceMaterial } from "@reintersect/effect/services";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { Option } from "effect";

export type ResourceRow = Pick<
  Prisma.ConnectorResourceGetPayload<Prisma.ConnectorResourceDefaultArgs>,
  "externalRef" | "provider" | "url" | "title" | "state" | "syncedAt" | "goneAt"
>;

export type DecisionResourceTarget = Extract<
  ExternalReferenceTarget,
  { readonly provider: DecisionExternalResourceReference["provider"] }
>;

export interface ResourceCandidate {
  readonly provider: DecisionResourceTarget["provider"];
  readonly link: ConnectorResourceLink;
  readonly attrs: ExternalReferenceAttrs | null;
  readonly linkedToPost: boolean;
}

export interface InlineResourceLink {
  readonly url: string;
  readonly attrs: ExternalReferenceAttrs | null;
}

export interface ResolvedInlineResourceLink extends InlineResourceLink {
  readonly link: ConnectorResourceLink;
}

export type MaterialOutcome =
  | { readonly kind: "material"; readonly material: SourceMaterial }
  | { readonly kind: "unavailable"; readonly reason: DecisionResourceUnavailableReason };

export interface DecisionResourceRead {
  readonly originalRef: string;
  readonly candidate: ResourceCandidate;
  readonly row: Option.Option<ResourceRow>;
  readonly target: Option.Option<DecisionResourceTarget>;
  readonly outcome: MaterialOutcome;
}
