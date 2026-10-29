import type { PublicLinkNotShareableReason } from "@reintersect/effect/errors";
import type { PublicLinkGateTarget, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { StoryAudienceKind } from "@reintersect/effect/schema";
import { Match, Option } from "effect";

export interface StoryLinkRow {
  readonly id: string;
  readonly audienceKind: StoryAudienceKind;
  readonly audienceTeamId: string | null;
  readonly audienceAgentConversationId: string | null;
  readonly audienceMemberId: string | null;
  readonly dismissedAt: number | null;
  readonly mergedIntoStoryId: string | null;
  readonly archivedAt: number | null;
  readonly state?: { readonly docRevision: number } | undefined;
}

export interface StoryLinkChat {
  readonly id: string;
  readonly memberId: string;
}

export interface StoryPublicLinkSourceOptions {
  readonly story: StoryLinkRow;
  readonly chat: StoryLinkChat | undefined;
}

export type StoryShareRefusal = Extract<
  PublicLinkNotShareableReason,
  "story_closed" | "pair_story" | "not_owner" | "external_circle"
>;

const storyOwner = ({ story, chat }: StoryPublicLinkSourceOptions) =>
  Match.value(story.audienceKind).pipe(
    Match.withReturnType<Option.Option<string | null>>(),
    Match.when("agentChat", () =>
      Option.fromNullable(chat).pipe(
        Option.filter(({ id }) => id === story.audienceAgentConversationId),
        Option.map(({ memberId }) => memberId),
      ),
    ),
    Match.when("member", () => Option.some(story.audienceMemberId)),
    Match.orElse(() => Option.some(null)),
  );

export const storyPublicLinkSource = (options: StoryPublicLinkSourceOptions) => {
  const { story } = options;

  return Option.map(
    storyOwner(options),
    (ownerMemberId) =>
      ({
        kind: "story",
        storyId: story.id,
        teamId: story.audienceTeamId,
        audience: story.audienceKind,
        ownerMemberId,
        closed:
          story.dismissedAt !== null ||
          story.mergedIntoStoryId !== null ||
          story.archivedAt !== null,
        docRevision: story.state?.docRevision ?? 0,
      }) satisfies PublicLinkSource,
  );
};

export const storyShareRefusal = (
  target: PublicLinkGateTarget | undefined,
): StoryShareRefusal | null => {
  if (target?.kind !== "story") return null;

  const { audience, circle, ownerMemberId, viewerMemberId, closed } = target;

  if (closed) return "story_closed";
  if (audience === "pair") return "pair_story";
  if (ownerMemberId !== null && ownerMemberId !== viewerMemberId) return "not_owner";
  if (circle !== null && (circle.external || circle.connected)) return "external_circle";

  return null;
};
