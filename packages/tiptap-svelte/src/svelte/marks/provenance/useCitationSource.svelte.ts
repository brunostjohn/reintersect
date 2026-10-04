import type { CitationDataAdapter, CitationSourceArgs } from "./types";
import { m } from "@reintersect/copy/messages";

const CITATION_PRESENTATION = {
  post: {
    contentType: "posts",
    label: null,
    navigationLabel: m.editor_provenance_open_post(),
  },
  reply: {
    contentType: "comments",
    label: null,
    navigationLabel: m.editor_provenance_open_reply(),
  },
  resolution_note: {
    contentType: "comments",
    label: m.editor_provenance_resolution_note(),
    navigationLabel: m.editor_provenance_open_conversation(),
  },
} as const;

export const useCitationSource = (
  data: CitationDataAdapter,
  getInput: () => CitationSourceArgs,
) => {
  const input = $derived(getInput());
  const sourceQuery = data.useCitationSource(() => input);
  const loaded = $derived(sourceQuery.current);
  const source = $derived(loaded?.message ?? null);
  const complete = $derived(sourceQuery.status === "complete" || sourceQuery.status === "notFound");
  const error = $derived(sourceQuery.status === "error" ? sourceQuery.error : undefined);
  const citation = $derived({
    ...CITATION_PRESENTATION[input.kind],
    complete,
    error,
    loading: !(source || complete || error),
    postId: loaded?.postId,
    teamId: loaded?.teamId,
    replyId: input.kind === "reply" ? input.ref : undefined,
    href: loaded?.href,
    source,
  });

  return {
    get current() {
      return citation;
    },
  };
};
