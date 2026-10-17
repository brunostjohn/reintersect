import { useQuery } from "@reintersect/database/zero/react";
import { isPublicLinkTokenShape } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useMemo } from "react";

export type ConversationPublicLinkKind = "post" | "outcome";

export type ConversationPublicLinks = (postId: string) => ConversationPublicLinkKind | undefined;

const KINDS_BY_PRIORITY = ["post", "chatConversation"] as const;

export const useConversationPublicLinks = (teamId: string): ConversationPublicLinks => {
  const [links] = useQuery(queries.publicLinks.circleLinks({ teamId }));

  return useMemo(() => {
    const settled = Array.filter(links, ({ token }) => isPublicLinkTokenShape(token));
    const byPost = new Map(
      Array.flatMap(KINDS_BY_PRIORITY, (kind) =>
        Array.filterMap(settled, (link) =>
          link.kind === kind
            ? Option.map(Option.fromNullable(link.postId), (postId) => [postId, link] as const)
            : Option.none(),
        ),
      ),
    );

    return (postId) => {
      const link = byPost.get(postId);

      if (link === undefined) return undefined;

      return link.kind === "chatConversation" && link.shape === "outcome" ? "outcome" : "post";
    };
  }, [links]);
};
