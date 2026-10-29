import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  agentConversationPath,
  circlePath,
  conversationPath,
  formatChatMessagePermalinkHash,
  formatDecisionPermalinkHash,
  personPath,
  storyPath,
} from "@reintersect/effect/schema";
import {
  fromZeroQuery,
  setReferenceDataAdapter,
  type ZeroQueryLike,
} from "@reintersect/tiptap-svelte/adapters";
import { callReferenceHref } from "@reintersect/tiptap-svelte/callReference";
import { screenStudioMediaUrl } from "@reintersect/tiptap-svelte/embedPoster";
import { faviconSrc, linkImageUrl } from "@reintersect/tiptap-svelte/webImages";
import { queries } from "@reintersect/zero";
import { conversationTurnState, postCounts } from "@reintersect/zero/helpers";
import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
import { Array, Option, pipe, String } from "effect";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { storyReferenceHref } from "$lib/components/stories/storyOpenedFrom";
import { wrapApollo } from "$lib/utils";
import { actorData } from "./actorData";

const REFERENCE_QUERY_TTL = "1m";
const GRANOLA_MEMBER_TTL = "1m";

interface CircleScopeRow {
  readonly teamId: string | null;
  readonly postId: string | null;
}

const circleCallQuery = <Row extends CircleScopeRow>(query: ZeroQueryLike<Row>) => ({
  get current() {
    const row = query.current;

    return row === undefined || row.teamId === null || row.postId === null
      ? undefined
      : { ...row, teamId: row.teamId, postId: row.postId };
  },
  get details() {
    return query.details;
  },
  get stale() {
    return query.stale;
  },
});

interface TeamRow {
  readonly name: string;
  readonly emoji: string | null;
  readonly slug: string | null;
}

interface MemberRow {
  readonly id: string;
  readonly user?: {
    readonly email?: string | null;
    readonly firstName?: string | null;
    readonly image?: string | null;
    readonly lastName?: string | null;
    readonly name?: string | null;
  } | null;
}

const circleData = (team: TeamRow) => ({
  name: team.name,
  emoji: team.emoji,
  href: team.slug ? circlePath({ teamSlug: team.slug }) : undefined,
});

const memberData = (member: MemberRow) => ({
  id: member.id,
  name: userDisplayName(member.user, ""),
  imageUrl: wrapApollo(member.user?.image),
});

const participantMemberData = (member: MemberRow) => ({
  id: member.id,
  name: member.user ? userDisplayName(member.user, "") : undefined,
  imageUrl: wrapApollo(member.user?.image),
});

const personShortName = (name: string, firstName: string | null | undefined) =>
  pipe(
    Option.fromNullable(firstName),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => Array.headNonEmpty(String.split(String.trim(name), " "))),
  );

export const provideZeroReferenceData = () => {
  const z = useZero();

  setReferenceDataAdapter({
    get scope() {
      return z.context?.orgId;
    },
    get selfMemberId() {
      return z.context?.memberId;
    },
    useConnectorResource: (args) =>
      fromZeroQuery(
        useZeroQuery(
          () => {
            const lookup = args();

            return lookup ? queries.connectorResources.byRef(lookup) : undefined;
          },
          { ttl: REFERENCE_QUERY_TTL },
        ),
        {
          transformData: (row) => ({
            provider: row.provider,
            externalRef: row.externalRef,
            url: row.url,
            title: row.title,
            description: row.description,
            state: row.state,
            authorLogin: row.authorLogin,
            authorName: row.authorName,
            authorAvatarUrl: row.authorAvatarUrl,
            externalCreatedAt: row.externalCreatedAt,
            externalUpdatedAt: row.externalUpdatedAt,
            details: row.details,
            syncedAt: row.syncedAt,
            goneAt: row.goneAt,
          }),
        },
      ),
    useReintersectPost: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target ? queries.posts.reference({ postId: target.postId }) : undefined;
        }),
        {
          transformData: (post) => ({
            id: post.id,
            teamId: post.teamId,
            title: post.title,
            aiGeneratedTitle: post.aiGeneratedTitle,
            content: post.content,
            createdAt: post.createdAt,
            replyCount: postCounts(post).commentCount,
            currentDecisionId: post.currentDecisionId,
            currentDecisionTitle: post.currentDecision?.titleText,
            href: post.team?.slug
              ? conversationPath({ postId: post.id, teamSlug: post.team.slug })
              : undefined,
            circle: post.team ? circleData(post.team) : undefined,
            author: post.author ? actorData(post.author) : undefined,
          }),
        },
      ),
    useReintersectMessage: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target
            ? queries.circleChat.messageReference({ messageId: target.messageId })
            : undefined;
        }),
        {
          transformData: (message) => ({
            id: message.id,
            content: message.content,
            createdAt: message.createdAt,
            href: message.team?.slug
              ? `${circlePath({ teamSlug: message.team.slug })}${formatChatMessagePermalinkHash(message.id)}`
              : undefined,
            circle: message.team ? circleData(message.team) : undefined,
            author: message.author ? actorData(message.author) : undefined,
          }),
        },
      ),
    useReintersectDecision: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target
            ? queries.decisions.byId({ decisionId: target.decisionId, postId: target.postId })
            : undefined;
        }),
        {
          transformData: (decision) => ({
            id: decision.id,
            postId: decision.postId,
            titleText: decision.titleText,
            document: decision.document,
            createdAt: decision.createdAt,
            href: decision.post?.team?.slug
              ? `${conversationPath({ postId: decision.postId, teamSlug: decision.post.team.slug })}${formatDecisionPermalinkHash(decision.id)}`
              : undefined,
            post: decision.post
              ? {
                  teamId: decision.post.teamId,
                  title: decision.post.title,
                  aiGeneratedTitle: decision.post.aiGeneratedTitle,
                  currentDecisionId: decision.post.currentDecisionId,
                  circle: decision.post.team ? circleData(decision.post.team) : undefined,
                }
              : undefined,
            participants: decision.participants.map((participant) => ({
              role: participant.role,
              memberId: participant.memberId,
              member: participant.member ? participantMemberData(participant.member) : null,
            })),
          }),
        },
      ),
    useReintersectConversation: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target ? queries.ai.conversation({ id: target.conversationId }) : undefined;
        }),
        {
          transformData: (conversation) => ({
            title: conversation.title,
            ownerName: userDisplayName(conversation.member?.user, ""),
            messageCount: conversationTurnState(conversation).messageCount,
            lastMessageAt: conversation.lastMessageAt,
            href: agentConversationPath({ conversationId: conversation.id }),
          }),
        },
      ),
    useReintersectCall: (args) =>
      fromZeroQuery(
        circleCallQuery(
          useZeroQuery(() => {
            const target = args();

            return target ? queries.calls.reference({ callId: target.callId }) : undefined;
          }),
        ),
        {
          transformData: (call) => ({
            id: call.id,
            postId: call.postId,
            teamId: call.teamId,
            status: call.status,
            title: call.title,
            postTitle: call.post?.title,
            postAiGeneratedTitle: call.post?.aiGeneratedTitle,
            startedAt: call.startedAt,
            scheduledFor: call.scheduledFor,
            durationSeconds: call.durationSeconds,
            summary: call.summary,
            liveHeadline: call.liveHeadline,
            recapTranscriptVersion: call.summaryTranscriptVersion ?? call.transcriptVersion,
            href: call.team?.slug
              ? callReferenceHref({
                  callId: call.id,
                  postId: call.postId,
                  status: call.status,
                  teamSlug: call.team.slug,
                  anchor: args()?.anchor,
                })
              : undefined,
            circle: call.team ? circleData(call.team) : undefined,
          }),
        },
      ),
    useReintersectCallMoment: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target
            ? queries.callRecap.transcriptSegment({
                callId: target.callId,
                teamId: target.teamId,
                transcriptVersion: target.transcriptVersion,
                seq: target.seq,
              })
            : undefined;
        }),
        { transformData: (segment) => ({ startMs: segment.startMs }) },
      ),
    useReintersectStory: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target ? queries.stories.reference({ storyId: target.storyId }) : undefined;
        }),
        {
          transformData: (story) => ({
            id: story.id,
            emoji: story.emoji,
            title: story.title,
            phase: story.phase,
            phaseSetByPerson: story.phaseSource === "person",
            whereStands: story.whereStands,
            lastActivityAt: story.lastActivityAt,
            waitingOnMemberIds: story.waitingOnMemberIds,
            waitingOnPersonIds: story.waitingOnPersonIds,
            waitingOnProbablePersonIds: story.waitingOnProbablePersonIds,
            waitingOnLabel: story.waitingOnLabel,
            dismissed: story.dismissedAt !== null,
            archived: story.archivedAt !== null,
            mergedIntoStoryId: story.mergedIntoStoryId,
            href: storyReferenceHref(storyPath({ storyId: story.id })),
          }),
        },
      ),
    useReintersectPerson: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target ? queries.people.person({ memberId: target.memberId }) : undefined;
        }),
        {
          transformData: (person) => {
            const name = userDisplayName(person.user);

            return {
              id: person.id,
              name,
              shortName: personShortName(name, person.user?.firstName),
              subtitle: person.subtitle,
              imageUrl: wrapApollo(person.user?.image),
              imageSrcset: person.user ? buildAvatarSrcset(person.user) : undefined,
              href: personPath({ personId: person.id }),
            };
          },
        },
      ),
    useReintersectStoryWaitingPeople: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target
            ? queries.stories.waitingPeople({ personIds: [...target.personIds] })
            : undefined;
        }),
        { transformData: (people) => Array.map(people, ({ id, name }) => ({ id, name })) },
      ),
    useReintersectCircle: (args) =>
      fromZeroQuery(
        useZeroQuery(() => {
          const target = args();

          return target ? queries.circles.findBySlug({ teamSlug: target.circleSlug }) : undefined;
        }),
        {
          transformData: (circle) => ({
            id: circle.id,
            slug: circle.slug,
            name: circle.name,
            emoji: circle.emoji,
            description: circle.description,
            visibility: circle.visibility,
            external: circle.external,
            href: circlePath({ teamSlug: circle.slug }),
          }),
        },
      ),
    useGranolaMembers: (args) =>
      fromZeroQuery(
        useZeroQuery(() => (args() ? queries.orgs.orgMembers({ search: undefined }) : undefined), {
          ttl: GRANOLA_MEMBER_TTL,
        }),
        {
          transformData: (members) =>
            Array.filterMap(members, (member) =>
              Option.map(Option.fromNullable(member.user?.email), (email) => ({
                ...memberData(member),
                email,
              })),
            ),
        },
      ),
    imageUrls: { linkImage: linkImageUrl, favicon: faviconSrc },
    embedMedia: { screenStudio: screenStudioMediaUrl },
  });
};
