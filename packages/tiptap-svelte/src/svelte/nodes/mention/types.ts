import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
import type { Component } from "svelte";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";

export interface MentionTargetArgs {
  readonly id: string;
}

export interface MentionMemoryFact {
  readonly id: string;
  readonly text: string;
  readonly createdAt: number;
}

export interface MentionMemoryEntity {
  readonly kind: "member" | "circle";
  readonly id: string;
}

export interface PersonMentionData {
  readonly name: string | null;
  readonly imageUrl: string | undefined;
  readonly imageSrcset: string | undefined;
  readonly href: string | undefined;
  readonly role: string | null;
  readonly subtitle: string | null;
  readonly timeZone: string | null;
}

export interface PersonMentionSharedCircle {
  readonly emoji: string;
  readonly name: string;
  readonly slug: string;
}

export interface MentionActorData {
  readonly id: string;
  readonly kind: ActorIdentityKind;
  readonly name: string | undefined;
  readonly imageUrl: string | undefined;
  readonly imageSrcset: string | undefined;
  readonly href: string | undefined;
}

export interface PostMentionCircleData {
  readonly id: string;
  readonly name: string;
  readonly emoji: string | null;
  readonly href: string | undefined;
}

export interface PostMentionData {
  readonly title: unknown;
  readonly aiGeneratedTitle?: string | null;
  readonly content: unknown;
  readonly createdAt: number | null;
  readonly replyCount: number;
  readonly href: string | undefined;
  readonly circle: PostMentionCircleData | undefined;
  readonly author: MentionActorData | undefined;
}

export interface CircleMentionData {
  readonly name: string | null;
  readonly emoji: string | null;
  readonly description: string | null;
  readonly href: string | undefined;
  readonly slug?: string;
}

export interface AgentConversationMentionData {
  readonly title: string | null;
  readonly ownerName: string;
  readonly messageCount: number;
  readonly lastMessageAt: number | null;
  readonly sharedCount: number;
  readonly href: string;
}

export interface MentionDataAdapter {
  readonly selfMemberId: string | undefined;
  readonly usePerson: FromAdapter<PersonMentionData, MentionTargetArgs>;
  readonly useSharedCircles?: FromAdapter<
    readonly PersonMentionSharedCircle[],
    MentionTargetArgs | undefined
  >;
  readonly useMemoryFacts?: FromAdapter<
    readonly MentionMemoryFact[],
    MentionMemoryEntity | undefined
  >;
  readonly usePost: FromAdapter<PostMentionData, MentionTargetArgs>;
  readonly useCircle: FromAdapter<CircleMentionData, MentionTargetArgs>;
  readonly useAgentConversation: FromAdapter<AgentConversationMentionData, MentionTargetArgs>;
}

export interface PersonCardExtraProps {
  readonly memberId: string;
  readonly class?: string;
}

export interface PersonCardExtras {
  readonly avatarBadge: Component<Pick<PersonCardExtraProps, "memberId">>;
  readonly avatarFaceClass: string;
  readonly details: Component<PersonCardExtraProps>;
}

export interface CircleCardExtraProps {
  readonly slug: string;
}

export interface CircleCardExtras {
  readonly card: Component<CircleCardExtraProps>;
}
