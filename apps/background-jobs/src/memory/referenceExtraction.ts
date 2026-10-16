import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ExtractedReferenceForm } from "./referenceLink";
import { getLinkHrefs, getReferenceNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, HashMap, Option, pipe } from "effect";
import { referenceLink } from "./referenceLink";

export type { ExtractedReferenceForm } from "./referenceLink";

export const REFERENCES_PER_MESSAGE = 20;

export type ReferenceSourceKind = "post" | "reply";

export interface ExtractedReference {
  readonly form: ExtractedReferenceForm;
  readonly link: ConnectorResourceLink;
  readonly nodeTitle: string | null;
  readonly position: number;
}

export interface MessageReferences {
  readonly authorMemberId: string | null;
  readonly references: ReadonlyArray<ExtractedReference>;
  readonly sourceId: string;
  readonly sourceKind: ReferenceSourceKind;
}

type ReferenceCandidate = Omit<ExtractedReference, "position">;

const FORM_STRENGTH: Record<ExtractedReferenceForm, number> = { link: 0, chip: 1, block: 2 };

const strongest = (candidates: ReadonlyArray<ReferenceCandidate>, first: ReferenceCandidate) =>
  Array.reduce(candidates, first, (best, candidate) =>
    FORM_STRENGTH[candidate.form] > FORM_STRENGTH[best.form] ? candidate : best,
  );

export const settleReferences = (candidates: ReadonlyArray<ReferenceCandidate>) =>
  pipe(
    candidates,
    Array.dedupeWith((left, right) => left.link.externalRef === right.link.externalRef),
    Array.map((first) =>
      strongest(
        Array.filter(candidates, ({ link }) => link.externalRef === first.link.externalRef),
        first,
      ),
    ),
    Array.take(REFERENCES_PER_MESSAGE),
    Array.map((candidate, position) => ({ ...candidate, position })),
  );

export interface ExtractMessageReferencesOptions {
  readonly appOrigins: ReadonlyArray<string>;
  readonly authorMemberId: string | null;
  readonly documents: ReadonlyArray<JSONContent | null | undefined>;
  readonly sourceId: string;
  readonly sourceKind: ReferenceSourceKind;
}

export const extractReferences = ({
  appOrigins,
  documents,
}: Pick<ExtractMessageReferencesOptions, "appOrigins" | "documents">) => {
  const nodes = Array.filterMap(getReferenceNodes(...documents), ({ form, title, url, ...node }) =>
    Option.map(referenceLink({ appOrigins, form, node, url }), (link) => ({
      form,
      link,
      nodeTitle: title,
    })),
  );
  const links = Array.filterMap(getLinkHrefs(...documents), (url) =>
    Option.map(referenceLink({ appOrigins, form: "link", url }), (link) => ({
      form: "link" as const,
      link,
      nodeTitle: null,
    })),
  );

  return settleReferences([...nodes, ...links]);
};

export const extractMessageReferences = ({
  appOrigins,
  documents,
  ...source
}: ExtractMessageReferencesOptions) => ({
  ...source,
  references: extractReferences({ appOrigins, documents }),
});

export interface CanonicalMessageReferencesOptions {
  readonly canonical: HashMap.HashMap<string, ConnectorResourceLink>;
  readonly message: MessageReferences;
}

export const canonicalMessageReferences = ({
  canonical,
  message,
}: CanonicalMessageReferencesOptions) => ({
  ...message,
  references: settleReferences(
    Array.filterMap(message.references, ({ form, link, nodeTitle }) =>
      Option.map(HashMap.get(canonical, link.externalRef), (resolved) => ({
        form,
        link: resolved,
        nodeTitle,
      })),
    ),
  ),
});
