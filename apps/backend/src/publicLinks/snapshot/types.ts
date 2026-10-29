import type {
  PublicStoryConversation,
  PublicStoryDecision,
  PublicStoryMessage,
  PublicStoryPlace,
  PublicStoryRegion,
} from "@reintersect/effect/types";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Data, type HashMap } from "effect";

export type FrozenStoryLiveKind = "conversations" | "decisions";

interface FrozenStoryUnitBase {
  readonly blockId: string;
  readonly region: PublicStoryRegion;
}

interface FrozenStoryRunBase extends FrozenStoryUnitBase {
  readonly messageIds: ReadonlyArray<string>;
}

export type FrozenStoryUnit = Data.TaggedEnum<{
  Prose: FrozenStoryUnitBase & { readonly node: StoryNodeJson };
  Run: FrozenStoryRunBase & { readonly teamId: string };
  AgentRun: FrozenStoryRunBase & { readonly conversationId: string };
  Live: FrozenStoryUnitBase & { readonly kind: FrozenStoryLiveKind };
}>;

export const FrozenStoryUnit = Data.taggedEnum<FrozenStoryUnit>();

export interface FrozenStoryTitle {
  readonly emoji: string | null;
  readonly text: string;
}

export interface FrozenStoryDoc {
  readonly title: FrozenStoryTitle;
  readonly units: ReadonlyArray<FrozenStoryUnit>;
}

export interface FrozenStoryRun {
  readonly circle: PublicStoryPlace | null;
  readonly messages: ReadonlyArray<PublicStoryMessage>;
}

export interface FrozenStoryLists {
  readonly conversations: ReadonlyArray<PublicStoryConversation>;
  readonly decisions: ReadonlyArray<PublicStoryDecision>;
}

export interface StoryQuoteAuthor {
  readonly name: string;
  readonly avatarUrl: string | null;
}

export interface StoryQuoteFact {
  readonly author: StoryQuoteAuthor | null;
  readonly place: PublicStoryPlace | null;
  readonly at: string | null;
}

export interface StoryCleanFacts {
  readonly quotes: HashMap.HashMap<string, StoryQuoteFact>;
  readonly videoOwners: HashMap.HashMap<string, string>;
}

export interface StoryBlockOwnership {
  readonly machine: boolean;
  readonly deletable: boolean;
}

export interface StoryCleanContext extends StoryBlockOwnership {
  readonly origins: HashMap.HashMap<string, StoryBlockOwnership>;
  readonly facts: StoryCleanFacts;
}

export interface StoryCleanInput {
  readonly type?: string;
  readonly attrs?: { readonly [key: string]: unknown };
  readonly content?: ReadonlyArray<StoryCleanInput>;
  readonly marks?: ReadonlyArray<StoryCleanMark>;
  readonly text?: string;
}

export interface StoryCleanMark {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: unknown };
}
