import type { ProvenanceSourceKind } from "@reintersect/tiptap/isomorphic";
import { conversationPath, replyPath } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";

interface CitationSourceInput {
  kind: ProvenanceSourceKind;
  ref: string;
}

const CITATION_PRESENTATION = {
  post: {
    contentType: "posts",
    label: null,
    navigationLabel: "Open the original post",
  },
  reply: {
    contentType: "comments",
    label: null,
    navigationLabel: "Open this reply in the thread",
  },
  resolution_note: {
    contentType: "comments",
    label: "Resolution note",
    navigationLabel: "Open the conversation",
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
  const citation = $derived({ ...CITATION_PRESENTATION[input.kind], href, source });

  return {
    get current() {
      return citation;
    },
  };
};
