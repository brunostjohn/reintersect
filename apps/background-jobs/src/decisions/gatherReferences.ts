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

type ProjectedMention = Extract<ProjectedSegment, { readonly type: "mention" }>;
type ProjectedObjectMention = ProjectedMention & {
  readonly attrs: ProjectedMention["attrs"] & { readonly itemType: "circle" | "post" };
};

interface LoadDecisionObjectReferencesOptions {
  readonly organizationId: string;
  readonly projectedSegments: readonly ProjectedSegment[];
  readonly requestedByMemberId: string;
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

const postReferenceContext = (post: {
  readonly aiGeneratedSummary: string | null;
  readonly currentDecision: { readonly summaryText: string; readonly titleText: string } | null;
}): Extract<DecisionObjectReference, { readonly kind: "post" }>["context"] => {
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
  organizationId,
  projectedSegments,
  requestedByMemberId,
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
  const circleIds = idsFor(mentions, "circle");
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
              },
              select: {
                id: true,
                title: true,
                aiGeneratedSummary: true,
                currentDecision: { select: { titleText: true, summaryText: true } },
                team: { select: { name: true, emoji: true } },
              },
            }),
    },
    { concurrency: 2 },
  );
  const circlesById = HashMap.fromIterable(Array.map(circles, (circle) => [circle.id, circle]));
  const postsWithTitles = yield* Effect.forEach(posts, (post) =>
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
            description: boundedNullableText(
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
          context: postReferenceContext(post),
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
