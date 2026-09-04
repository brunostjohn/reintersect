import type { Option } from "effect";

export type StarterCategory = "discuss" | "decide" | "do" | "generic";

export interface StarterCircle {
  readonly id: string;
  readonly name: string;
  readonly hasUnread: boolean;
}

export interface StarterPost {
  readonly postId: string;
  readonly title: string;
  readonly circleName: string | null;
}

export interface StarterPerson {
  readonly memberId: string;
  readonly name: string;
}

export interface StarterDecision {
  readonly postId: string;
  readonly title: string;
}

export interface StarterRepository {
  readonly repositoryId: string;
  readonly fullName: string;
  readonly openedBefore: boolean;
}

export interface StarterPullRequest {
  readonly fullName: string;
  readonly number: number;
}

export interface StarterEntities {
  readonly circles: ReadonlyArray<StarterCircle>;
  readonly unreadPosts: ReadonlyArray<StarterPost>;
  readonly recentPosts: ReadonlyArray<StarterPost>;
  readonly recentPeople: ReadonlyArray<StarterPerson>;
  readonly actionOwnerDecisions: ReadonlyArray<StarterDecision>;
  readonly recentSearches: ReadonlyArray<string>;
  readonly repositories: ReadonlyArray<StarterRepository>;
  readonly openPullRequests: ReadonlyArray<StarterPullRequest>;
  readonly codingEnabled: boolean;
  readonly agentNoun: string;
}

export const EMPTY_STARTER_ENTITIES: StarterEntities = {
  circles: [],
  unreadPosts: [],
  recentPosts: [],
  recentPeople: [],
  actionOwnerDecisions: [],
  recentSearches: [],
  repositories: [],
  openPullRequests: [],
  codingEnabled: false,
  agentNoun: "agent",
};

export type StarterPick = <A>(items: ReadonlyArray<A>) => Option.Option<A>;

export interface Starter {
  readonly key: string;
  readonly title: string;
  readonly category: StarterCategory;
  readonly entityFilled: boolean;
  readonly text: (entities: StarterEntities, pick: StarterPick) => Option.Option<string>;
}

export interface DealtStarter {
  readonly key: string;
  readonly title: string;
  readonly category: StarterCategory;
  readonly text: string;
  readonly position: number;
}

export interface UnfinishedRepository {
  readonly owner: string;
  readonly name: string;
  readonly branchName: string | null;
  readonly pullRequestNumber: number | null;
  readonly pullRequestUrl: string | null;
  readonly pullRequestState: string | null;
}

export interface UnfinishedConversationRow {
  readonly id: string;
  readonly title: string | null;
  readonly lastMessageAt: number;
  readonly lastParticipatedAt: number;
  readonly hasError: boolean;
  readonly isRunning: boolean;
  readonly todos: unknown;
  readonly hasUnreadReply: boolean;
  readonly repositories: ReadonlyArray<UnfinishedRepository>;
}

export type ContinuityReason =
  | "running"
  | "failed"
  | "unreadReply"
  | "openPullRequest"
  | "openTodos"
  | "recent";

export interface ContinuityPullRequest {
  readonly fullName: string;
  readonly number: number;
  readonly url: string | null;
  readonly state: "draft" | "open";
}

export interface ContinuityRow {
  readonly conversationId: string;
  readonly title: string;
  readonly reason: ContinuityReason;
  readonly lastMessageAt: number;
  readonly isRunning: boolean;
  readonly hasError: boolean;
  readonly hasUnreadReply: boolean;
  readonly pullRequest: ContinuityPullRequest | null;
  readonly nextTodo: string | null;
  readonly openTodoCount: number;
  readonly isFavourite: boolean;
}
