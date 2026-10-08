import type { QueryResultType } from "@reintersect/database/zero";
import type { ProvenanceMessageSource } from "@reintersect/tiptap/isomorphic";
import { useQuery } from "@reintersect/database/zero/react";
import { actorDisplayName, userDisplayName } from "@reintersect/effect/clientUtils";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";

type CitedSourceInput = Pick<ProvenanceMessageSource, "kind" | "ref">;

type CitedPost = NonNullable<QueryResultType<typeof queries.citations.citedSource>>;

const authorNameOf = (kind: CitedSourceInput["kind"], post: CitedPost) => {
  if (kind === "post") return actorDisplayName(post.author, "");
  if (kind === "reply") return actorDisplayName(post.comments?.author, "");
  return userDisplayName(post.decisions?.sourceRun?.requestedByMember?.user, "");
};

export const useCitedSource = ({ kind, ref }: CitedSourceInput) => {
  const router = useRouter();
  const [post] = useQuery(queries.citations.citedSource({ kind, ref }));

  const navigate = () => {
    if (!post) return;
    router.push({
      pathname: "/conversation/[id]",
      params: {
        id: post.id,
        ...(kind === "reply" && { replyId: ref }),
        ...(kind === "reply" &&
          post.comments?.repliesToId && { parentReplyId: post.comments.repliesToId }),
        ...(kind === "resolution_note" && { decisionId: ref }),
      },
    });
  };

  return { authorName: post ? authorNameOf(kind, post) : "", navigate, post };
};
