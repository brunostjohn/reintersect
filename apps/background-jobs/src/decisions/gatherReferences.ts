import type { ProjectedSegment } from "@reintersect/tiptap/isomorphic/projection";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import {
  DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH,
  DECISION_OBJECT_REFERENCE_DESCRIPTION_MAX_LENGTH,
  DECISION_OBJECT_REFERENCE_EMOJI_MAX_LENGTH,
  DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH,
  DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH,
  type DecisionObjectReference,
  decisionObjectReferenceKey,
} from "@reintersect/decisions";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { sharedConversationIds } from "#referenceContext/connected";
import { CONNECT_SHARED_POST_WHERE, connectedCirclePeerId } from "#services/connectedCircles";

type ProjectedMention = Extract<ProjectedSegment, { readonly type: "mention" }>;
type ProjectedObjectMention = ProjectedMention & {
  readonly attrs: ProjectedMention["attrs"] & { readonly itemType: "circle" | "post" };
};

interface LoadDecisionObjectReferencesOptions {
  readonly connectedCircle: boolean;
  readonly organizationId: string;
  readonly projectedSegments: readonly ProjectedSegment[];
  readonly requestedByMemberId: string;
  readonly teamId: string;
}

const isObjectMention = (segment: ProjectedSegment): segment is ProjectedObjectMention =>
  segment.type === "mention" &&
  (segment.attrs.itemType === "circle" || segment.attrs.itemType === "post");

const idsFor = (mentions: readonly ProjectedObjectMention[], kind: "circle" | "post") =>
  pipe(
    mentions,
    Array.filter((mention) => mention.attrs.itemType === kind),
    Array.map((mention) => mention.attrs.id),
    HashSet.fromIterable,
    Array.fromIterable,
  );

const referenceEmoji = (emoji: string | null) =>
  emoji?.slice(0, DECISION_OBJECT_REFERENCE_EMOJI_MAX_LENGTH) ?? null;

const boundedNullableText = (value: string | null, maxLength: number) => {
  const text = value?.trim().slice(0, maxLength) ?? "";

  return text.length === 0 ? null : text;
};

interface PostContextSource {
  readonly aiGeneratedSummary: string | null;
  readonly currentDecision: {
    readonly crossable: boolean;
    readonly summaryText: string;
    readonly titleText: string;
  } | null;
}

const crossingPostContext = (post: PostContextSource): PostContextSource => ({
  aiGeneratedSummary: null,
  currentDecision: post.currentDecision?.crossable === true ? post.currentDecision : null,
});

interface SharedPostIdsOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly teamId: string;
}

const sharedPostIds = Effect.fn("decision.gatherReferences.sharedPosts")(function* ({
  postIds,
  teamId,
}: SharedPostIdsOptions) {
  const hostPeerId = yield* connectedCirclePeerId(teamId);

  return yield* Option.match(hostPeerId, {
    onNone: () => Effect.succeed(HashSet.empty<string>()),
    onSome: (peerId) => sharedConversationIds({ hostPeerId: peerId, postIds, teamId }),
  });
});

const postReferenceContext = (
  post: PostContextSource,
): Extract<DecisionObjectReference, { readonly kind: "post" }>["context"] => {
  if (post.currentDecision !== null) {
    return {
      type: "decision",
      title: post.currentDecision.titleText.slice(0, DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH),
      summary: post.currentDecision.summaryText.slice(
        0,
        DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH,
      ),
    };
  }

  const summary = boundedNullableText(
    post.aiGeneratedSummary,
    DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH,
  );

  return summary === null ? null : { type: "post_summary", summary };
};

export const loadDecisionObjectReferences = Effect.fn("decision.gatherReferences")(function* ({
  connectedCircle,
  organizationId,
  projectedSegments,
  requestedByMemberId,
  teamId,
}: LoadDecisionObjectReferencesOptions) {
  const db = yield* PrismaService;
  const mentions = pipe(
    projectedSegments,
    Array.filter(isObjectMention),
    Array.dedupeWith(
      (left, right) =>
        left.attrs.itemType === right.attrs.itemType && left.attrs.id === right.attrs.id,
    ),
  );
  const circleIds = Array.filter(
    idsFor(mentions, "circle"),
    (id) => !connectedCircle || id === teamId,
  );
  const postIds = idsFor(mentions, "post");
  const { circles, posts } = yield* Effect.all(
    {
      circles:
        circleIds.length === 0
          ? Effect.succeed([])
          : db.team.findMany({
              where: {
                id: { in: circleIds },
                orgId: organizationId,
                teamMembers: { some: { memberId: requestedByMemberId, disabled: false } },
              },
              select: { id: true, name: true, emoji: true, description: true },
            }),
      posts:
        postIds.length === 0
          ? Effect.succeed([])
          : db.teamMessageBoardPost.findMany({
              where: {
                id: { in: postIds },
                team: {
                  orgId: organizationId,
                  teamMembers: { some: { memberId: requestedByMemberId, disabled: false } },
                },
                ...(connectedCircle ? { teamId, ...CONNECT_SHARED_POST_WHERE } : {}),
              },
              select: {
                id: true,
                title: true,
                aiGeneratedSummary: true,
                currentDecision: {
                  select: { titleText: true, summaryText: true, crossable: true },
                },
                team: { select: { name: true, emoji: true } },
              },
            }),
    },
    { concurrency: 2 },
  );
  const circlesById = HashMap.fromIterable(Array.map(circles, (circle) => [circle.id, circle]));
  const readablePostIds = yield* Effect.if(connectedCircle, {
    onTrue: () => sharedPostIds({ postIds: Array.map(posts, ({ id }) => id), teamId }),
    onFalse: () => Effect.succeed(HashSet.fromIterable(Array.map(posts, ({ id }) => id))),
  });
  const readablePosts = Array.filter(posts, ({ id }) => HashSet.has(readablePostIds, id));
  const postsWithTitles = yield* Effect.forEach(readablePosts, (post) =>
    convertToPlainText("title", post.title as JSONContent).pipe(
      Effect.catchTag("ConvertToTextError", () =>
        Effect.logWarning("Decision reference post title could not be converted", {
          postId: post.id,
        }).pipe(Effect.as(null)),
      ),
      Effect.map((title) => ({ ...post, title })),
    ),
  );
  const postsById = HashMap.fromIterable(Array.map(postsWithTitles, (post) => [post.id, post]));
  const references = Array.filterMap(mentions, (mention) => {
    if (mention.attrs.itemType === "circle") {
      return pipe(
        HashMap.get(circlesById, mention.attrs.id),
        Option.map(
          (circle): DecisionObjectReference => ({
            referenceId: circle.id,
            kind: "circle",
            label:
              circle.name.trim().slice(0, DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH) || "circle",
            emoji: referenceEmoji(circle.emoji),
            contextLabel: null,
            description: connectedCircle
              ? null
              : boundedNullableText(
                  circle.description,
                  DECISION_OBJECT_REFERENCE_DESCRIPTION_MAX_LENGTH,
                ),
          }),
        ),
      );
    }

    return pipe(
      HashMap.get(postsById, mention.attrs.id),
      Option.map(
        (post): DecisionObjectReference => ({
          referenceId: post.id,
          kind: "post",
          label:
            post.title?.trim().slice(0, DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH) ||
            mention.attrs.text?.trim().slice(0, DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH) ||
            "mention",
          emoji: referenceEmoji(post.team.emoji),
          contextLabel: boundedNullableText(
            post.team.name,
            DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH,
          ),
          context: postReferenceContext(connectedCircle ? crossingPostContext(post) : post),
        }),
      ),
    );
  });

  return {
    references,
    byKey: HashMap.fromIterable(
      Array.map(references, (reference) => [decisionObjectReferenceKey(reference), reference]),
    ),
  };
});
