import type {
  ConversationPhase,
  HomeBriefEvent,
  HomeBriefSources,
  StoryPhase,
} from "@reintersect/effect/schema";
import type { CurrentUser } from "@reintersect/effect/services";
import type { Context } from "effect";

export interface HomeBriefConversationContext {
  readonly postId: string;
  readonly state: {
    readonly phase: ConversationPhase;
    readonly whereStands: string | null;
    readonly agreedStatement: string | null;
  } | null;
  readonly decision: {
    readonly title: string;
    readonly summary: string;
    readonly recordedAt: string;
  } | null;
  readonly messages: ReadonlyArray<{
    readonly author: string;
    readonly text: string;
    readonly at: string;
  }>;
}

export type HomeBriefReader = Context.Tag.Service<typeof CurrentUser>;

export interface HomeBriefStoryEvent extends HomeBriefSources {
  readonly _tag: "story";
  readonly id: string;
  readonly storyId: string;
  readonly title: string | null;
  readonly circleId: string | null;
  readonly circleName: string | null;
  readonly at: number;
  readonly phase: StoryPhase;
  readonly fromPhase: StoryPhase | null;
  readonly why: string | null;
  readonly actorName: string | null;
  readonly waitingOn: ReadonlyArray<string>;
  readonly whereStands: string | null;
}

export type BriefEvent = HomeBriefEvent | HomeBriefStoryEvent;
