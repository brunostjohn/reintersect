import type { JsonValue } from "@reintersect/database";
import { Schema } from "effect";
import indexDefinitions from "./meilisearch-index-definitions.json" with { type: "json" };
import {
  type MeiliIndexNameSchema,
  MeilisearchIndexDefinitionsSchema,
} from "./meilisearchManifest";

const STRICT_PARSE_OPTIONS = { onExcessProperty: "error" } as const;

export type MeiliIndexName = Schema.Schema.Type<typeof MeiliIndexNameSchema>;

export interface MembersIndexDocument {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  subtitle?: string;
  avatar?: string;
  orgId: string;
  createdAt: number;
  deactivated: boolean;
  name: string;
  email: string;
}

export interface CirclesIndexDocument {
  id: string;
  name: string;
  description: string | null;
  emoji: string;
  slug: string;
  image?: string;
  orgId: string;
}

export interface PostsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  author: string;
  authorName: string;
  circle: string;
  title: JsonValue;
  titleMarkdown: string;
  titleWithoutMarkdown: string;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
  summary: string;
  summaryWithoutMarkdown: string;
  betterTitle: string;
  createdAt: number;
  decisionTitle?: string;
  decisionDocumentText?: string;
  decidedAt?: number;
}

export interface DecisionsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  postId: string;
  author: string;
  circle: string;
  post: string;
  title: string;
  summary: string;
  context: string;
  entityNames: ReadonlyArray<string>;
  decidedAt: number;
}

export interface CommentsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  postId: string;
  author: string;
  circle: string;
  post: string;
  createdAt: number;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
}

export interface PostsSearchDocument
  extends Omit<PostsIndexDocument, "author" | "authorName" | "circle"> {
  author: MembersIndexDocument;
  circle: CirclesIndexDocument;
}

export interface CommentsSearchDocument
  extends Omit<CommentsIndexDocument, "author" | "circle" | "post"> {
  author: MembersIndexDocument;
  circle: CirclesIndexDocument;
  post: Omit<PostsIndexDocument, "authorName">;
}

export type MeiliIndexDocument =
  | MembersIndexDocument
  | CirclesIndexDocument
  | PostsIndexDocument
  | CommentsIndexDocument
  | DecisionsIndexDocument;

export type MeiliSearchDocument =
  | MembersIndexDocument
  | CirclesIndexDocument
  | PostsSearchDocument
  | CommentsSearchDocument;

export type MeiliIndexByName = {
  members: MembersIndexDocument;
  circles: CirclesIndexDocument;
  posts: PostsIndexDocument;
  comments: CommentsIndexDocument;
  decisions: DecisionsIndexDocument;
};

export const MEILISEARCH_INDEX_DEFINITIONS = Schema.decodeUnknownSync(
  MeilisearchIndexDefinitionsSchema,
  STRICT_PARSE_OPTIONS,
)(indexDefinitions);
