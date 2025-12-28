import { JsonValue } from "@reintersect/database";
import { Meilisearch } from "meilisearch";
import { Resource as SSTResource } from "sst";

export type MeiliIndexName = keyof MeiliIndexByName;

export interface MembersIndexDocument {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  subtitle?: string;
  avatar?: string;
  orgId: string;
  createdAt: number;
  name: string;
  email: string;
}

export interface CirclesIndexDocument {
  id: string;
  name: string;
  emoji: string;
  slug: string;
  image?: string;
  orgId: string;
}

export interface PostsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  title: JsonValue;
  titleMarkdown: string;
  titleWithoutMarkdown: string;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
  summary: string;
  summaryWithoutMarkdown: string;
  betterTitle: string;
  authorFirstName: string;
  authorLastName: string;
  authorEmail: string;
  authorAvatar?: string;
  authorSubtitle?: string;
  createdAt: number;
  teamSlug: string;
  teamEmoji: string;
  teamName: string;
}

export interface CommentsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  teamSlug: string;
  teamEmoji: string;
  teamName: string;
  postId: string;
  createdAt: number;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
  authorFirstName: string;
  authorLastName: string;
  authorEmail: string;
  authorAvatar?: string;
  authorSubtitle?: string;
  repliesToPostId: string;
  repliesToPostTitleMarkdown: string;
  repliesToPostSummaryMarkdown: string;
}

export type MeiliIndexDocument =
  | MembersIndexDocument
  | CirclesIndexDocument
  | PostsIndexDocument
  | CommentsIndexDocument;

export type MeiliIndexByName = {
  members: MembersIndexDocument;
  circles: CirclesIndexDocument;
  posts: PostsIndexDocument;
  comments: CommentsIndexDocument;
};

export const getMeiliIndex = (indexName: MeiliIndexName) =>
  meili.index<MeiliIndexByName[typeof indexName]>(indexName);

if (!process.env.MEILISEARCH_URL) {
  throw new Error("MEILISEARCH_URL is not set");
}

export const meili = new Meilisearch({
  host: process.env.MEILISEARCH_URL,
  apiKey:
    process.env.APP_STAGE === "local-dev" ? "masterKey" : SSTResource.MEILISEARCH_MASTER_KEY.value,
});

export * from "./services/meilisearch";
