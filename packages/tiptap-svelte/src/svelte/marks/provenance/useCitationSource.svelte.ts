import type { ProvenanceMessageSourceKind } from "@reintersect/tiptap/isomorphic";
import type { CitationDataAdapter, CitationSourceArgs } from "./types";
import { m } from "@reintersect/copy/messages";

const REPLY_PRESENTATION = {
  contentType: "comments",
  label: null,
  navigationLabel: m.editor_provenance_open_reply(),
} as const;

const RESOLUTION_NOTE_PRESENTATION = {
  contentType: "comments",
  label: m.editor_provenance_resolution_note(),
  navigationLabel: m.editor_provenance_open_conversation(),
} as const;

const CITATION_PRESENTATION = {
  post: {
    contentType: "posts",
    label: null,
    navigationLabel: m.editor_provenance_open_post(),
  },
  reply: REPLY_PRESENTATION,
  chat_message: REPLY_PRESENTATION,
  dm_message: REPLY_PRESENTATION,
  agent_message: REPLY_PRESENTATION,
  resolution_note: RESOLUTION_NOTE_PRESENTATION,
  decision: RESOLUTION_NOTE_PRESENTATION,
  coding_session: {
    contentType: "comments",
    label: m.editor_provenance_coding_session(),
    navigationLabel: m.editor_provenance_open_coding_sessions(),
  },
} as const satisfies Record<ProvenanceMessageSourceKind, unknown>;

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
