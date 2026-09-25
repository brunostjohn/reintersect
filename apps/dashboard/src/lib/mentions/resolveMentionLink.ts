import type { JSONContent } from "@tiptap/core";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { MentionIdSchema, makeMentionNode } from "@reintersect/tiptap/isomorphic";
import { contentToPlainText, type MentionLinkResolver } from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { DASHBOARD_URL } from "$lib/constants";
import { parseMentionLink, resolveCachedOrComplete } from "./mentionLinks";

export const useResolveMentionLink = (): MentionLinkResolver => {
  const auth = useAuthContext();
  const z = useZero();

  return (url) => {
    const target = parseMentionLink(url, [DASHBOARD_URL, "https://app.reintersect.com"]);
    const zero = z.current;
    if (!(target && zero)) return;

    if (target.kind === "person") {
      if (target.personId === auth.memberId) return;

      const query = queries.people.person({ memberId: target.personId });
      return resolveCachedOrComplete({
        read: (options) => zero.run(query, options),
        resolve: (person) => {
          const text = userDisplayName(person?.user, "").trim();
          if (!(person && text)) return;
          return makeMentionNode({
            id: MentionIdSchema.make(person.id),
            itemType: "person",
            text,
          });
        },
      });
    }

    if (target.kind === "circle") {
      const query = queries.circles.findBySlug({ teamSlug: target.teamSlug });
      return resolveCachedOrComplete({
        read: (options) => zero.run(query, options),
        resolve: (circle) => {
          if (!circle) return;
          return makeMentionNode({
            id: MentionIdSchema.make(circle.id),
            itemType: "circle",
            text: circle.name,
            emoji: circle.emoji ?? null,
          });
        },
      });
    }

    if (target.kind === "agentConversation") {
      const query = queries.ai.conversation({ id: target.conversationId });
      return resolveCachedOrComplete({
        read: (options) => zero.run(query, options),
        resolve: (conversation) => {
          if (!conversation) return;

          return makeMentionNode({
            id: MentionIdSchema.make(conversation.id),
            itemType: "agentConversation",
            text: conversation.title ?? "Untitled conversation",
            contextLabel: null,
          });
        },
      });
    }

    const query = queries.posts.reference({ postId: target.postId });
    return resolveCachedOrComplete({
      read: (options) => zero.run(query, options),
      resolve: (post) => {
        if (!post?.team) return;

        const text = post.title
          ? contentToPlainText(post.title as JSONContent, "title") || "Untitled post"
          : "Untitled post";
        return makeMentionNode({
          id: MentionIdSchema.make(post.id),
          itemType: "post",
          text,
          emoji: post.team.emoji ?? null,
          contextLabel: post.team.name,
        });
      },
    });
  };
};
