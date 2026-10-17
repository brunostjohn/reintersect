import type { PostReplyHintCitation } from "@reintersect/effect/schema";

export type HintSourceKind = "call" | "conversation" | "decision" | "other";

export interface HintSource {
  readonly key: string;
  readonly citation: PostReplyHintCitation["kind"];
  readonly kind: HintSourceKind;
  readonly label: string;
  readonly href: string | null;
}

type MemoryCitation = Extract<PostReplyHintCitation, { kind: "memory" }>;

const RECAP_PATH_PATTERN = /\/conversation\/[^/]+\/call\/[^/]+\/summary\/?$/u;

const pathOf = (permalink: string) => permalink.split(/[?#]/u)[0] ?? permalink;

export const citationKey = (citation: PostReplyHintCitation) =>
  citation.kind === "memory" ? `memory:${citation.memoryId}` : `decision:${citation.decisionId}`;

const memorySourceKind = ({ permalink }: MemoryCitation): HintSourceKind => {
  if (permalink === null) return "other";

  return RECAP_PATH_PATTERN.test(pathOf(permalink)) ? "call" : "conversation";
};

export const hintSource = (citation: PostReplyHintCitation): HintSource => {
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
