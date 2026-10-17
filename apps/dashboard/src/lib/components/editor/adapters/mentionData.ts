import type { PersonMentionData } from "@reintersect/tiptap-svelte";
import { externalAuthorSubtitle } from "@reintersect/connect-svelte/externalAuthor";
import { actorIdentity, userDisplayName } from "@reintersect/effect/clientUtils";
import {
  agentConversationPath,
  circlePath,
  conversationPath,
  personPath,
} from "@reintersect/effect/schema";
import {
  fallbackWhenNotFound,
  fromZeroQuery,
  setMentionDataAdapter,
} from "@reintersect/tiptap-svelte/adapters";
import { queries } from "@reintersect/zero";
import { conversationTurnState, postCounts, uniqueMemoryTexts } from "@reintersect/zero/helpers";
import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
import { Option } from "effect";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { wrapApollo } from "$lib/utils";
import { actorData } from "./actorData";

const DETAIL_TTL = "30s";

export const provideZeroMentionData = () => {
  const z = useZero();

  setMentionDataAdapter({
    get selfMemberId() {
      return z.context?.memberId;
    },
    usePerson: (args) => {
      const member = fromZeroQuery(
        useZeroQuery(() => queries.people.person({ memberId: args().id })),
        {
          transformData: (person) => ({
            name: person.user?.name ?? null,
            imageUrl: wrapApollo(person.user?.image),
            imageSrcset: person.user ? buildAvatarSrcset(person.user) : undefined,
            href: personPath({ personId: person.id }),
            role: person.role,
            subtitle: person.subtitle,
            timeZone: person.timeZone,
          }),
        },
      );
      const external = fromZeroQuery(
        useZeroQuery(() =>
          member.status === "notFound"
            ? queries.connect.externalPerson({ actorId: args().id })
            : undefined,
        ),
        {
          transformData: (actor) => {
            const { name, imageUrl } = actorData(actor);

            return {
              name: name ?? null,
              imageUrl,
              imageSrcset: undefined,
              href: undefined,
              role: null,
              subtitle: Option.getOrNull(
                Option.map(actorIdentity(actor).external, externalAuthorSubtitle),
              ),
              timeZone: null,
            };
          },
        },
      );

      return fallbackWhenNotFound<PersonMentionData>(member, external);
    },
    useSharedCircles: (args) =>
      fromZeroQuery(
        useZeroQuery(
          () => {
            const target = args();

            return target ? queries.people.sharedCircles({ memberId: target.id }) : undefined;
          },
          { ttl: DETAIL_TTL },
        ),
        {
          transformData: (teams) =>
            teams.map((team) => ({ emoji: team.emoji, name: team.name, slug: team.slug })),
        },
      ),
    useMemoryFacts: (args) =>
      fromZeroQuery(
        useZeroQuery(
          () => {
            const target = args();

            return target
              ? queries.memories.entityFacts({ kind: target.kind, id: target.id })
              : undefined;
          },
          { ttl: DETAIL_TTL },
        ),
        { transformData: (facts) => uniqueMemoryTexts(facts) },
      ),
    usePost: (args) =>
      fromZeroQuery(
        useZeroQuery(() => queries.posts.reference({ postId: args().id })),
        {
          transformData: (post) => ({
            title: post.title,
            aiGeneratedTitle: post.aiGeneratedTitle,
            content: post.content,
            createdAt: post.createdAt,
            replyCount: postCounts(post).commentCount,
            href: post.team?.slug
              ? conversationPath({ postId: post.id, teamSlug: post.team.slug })
              : undefined,
            circle: post.team
              ? {
                  id: post.team.id,
                  name: post.team.name,
                  emoji: post.team.emoji,
                  href: post.team.slug ? circlePath({ teamSlug: post.team.slug }) : undefined,
                }
              : undefined,
            author: post.author ? actorData(post.author) : undefined,
          }),
        },
      ),
    useCircle: (args) =>
      fromZeroQuery(
        useZeroQuery(() => queries.circles.byId({ circleId: args().id })),
        {
          transformData: (circle) => ({
            name: circle.name,
            emoji: circle.emoji,
            description: circle.description,
            href: circle.slug ? circlePath({ teamSlug: circle.slug }) : undefined,
            slug: circle.slug,
          }),
        },
      ),
    useAgentConversation: (args) =>
      fromZeroQuery(
        useZeroQuery(() => queries.ai.conversation({ id: args().id })),
        {
          transformData: (conversation) => ({
            title: conversation.title,
            ownerName: userDisplayName(conversation.member?.user, ""),
            messageCount: conversationTurnState(conversation).messageCount,
            lastMessageAt: conversation.lastMessageAt,
            sharedCount:
              (conversation.sharedWithMembers?.length ?? 0) +
              (conversation.sharedWithCircles?.length ?? 0),
            href: agentConversationPath({ conversationId: conversation.id }),
          }),
        },
      ),
  });
};
