import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import type { MemorySourceGlyphKind } from "$lib/memory/callSource";
import { isCallSource } from "$lib/memory/callSource";

type MemoryCitation = Extract<PostReplyHintCitation, { kind: "memory" }>;

export interface HintCitationSource {
  readonly key: string;
  readonly citation: PostReplyHintCitation["kind"];
  readonly kind: MemorySourceGlyphKind;
  readonly label: string;
  readonly href: string | null;
}

export const citationKey = (citation: PostReplyHintCitation) =>
  citation.kind === "memory" ? `memory:${citation.memoryId}` : `decision:${citation.decisionId}`;

const memorySourceKind = ({ permalink }: MemoryCitation): MemorySourceGlyphKind => {
  if (isCallSource({ permalink, sourceKind: null })) return "call";

  return permalink === null ? "other" : "conversation";
};

export const citationSource = (citation: PostReplyHintCitation): HintCitationSource => {
  if (citation.kind === "decision") {
    return {
      key: citationKey(citation),
      citation: "decision",
      kind: "decision",
      label: citation.title,
      href: citation.permalink,
    };
  }

  return {
    key: citationKey(citation),
    citation: "memory",
    kind: memorySourceKind(citation),
    label: citation.sourceLabel ?? citation.text,
    href: citation.permalink,
  };
};
