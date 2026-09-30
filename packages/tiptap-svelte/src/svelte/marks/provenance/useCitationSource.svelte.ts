import type { ProvenanceMessageSourceKind } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { conversationPath, replyPath } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";

interface CitationSourceInput {
  kind: ProvenanceMessageSourceKind;
  ref: string;
}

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

export const useCitationSource = (getInput: () => CitationSourceInput) => {
  const input = $derived(getInput());
  const sourceQuery = useZeroQuery(() => queries.citations.citedSource(input));
  const source = $derived.by(() => {
    const post = sourceQuery.current;

    switch (input.kind) {
      case "post":
        return post ?? null;
      case "reply":
        return post?.comments ?? null;
      case "resolution_note": {
        const run = post?.decisions?.sourceRun;

        return run
          ? {
              authorId: run.requestedByMemberId,
              author: run.requestedByMember
                ? {
                    id: run.requestedByMember.id,
                    kind: "member" as const,
                    member: run.requestedByMember,
                  }
                : null,
              content: run.resolutionNote,
              createdAt: run.createdAt,
              editedAt: null,
            }
          : null;
      }
    }
  });
  const circleQuery = useZeroQuery(() =>
    sourceQuery.current?.teamId
      ? queries.circles.byId({ circleId: sourceQuery.current.teamId })
      : undefined,
  );
  const href = $derived.by(() => {
    const teamSlug = circleQuery.current?.slug;
    const postId = sourceQuery.current?.id;

    if (!(teamSlug && postId)) return undefined;
    if (input.kind !== "reply") return conversationPath({ postId, teamSlug });

    return replyPath({
      parentReplyId: sourceQuery.current?.comments?.repliesToId,
      postId,
      replyId: input.ref,
      teamSlug,
    });
  });
  const citation = $derived({
    ...CITATION_PRESENTATION[input.kind],
    complete: sourceQuery.complete,
    error: sourceQuery.error !== undefined,
    href,
    source,
  });

  return {
    get current() {
      return citation;
    },
  };
};
