import type { JsonValue } from "@reintersect/database";
import type { OpenAiEmbedder, Settings } from "meilisearch";

interface MeilisearchIndexDefinition {
  readonly name: MeiliIndexName;
  readonly settings: Settings;
  readonly embedder: {
    readonly name: string;
    readonly settings: Omit<OpenAiEmbedder, "apiKey">;
  };
}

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
  | CommentsIndexDocument;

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
};

export const MEILISEARCH_INDEX_DEFINITIONS = [
  {
    name: "members",
    settings: {
      filterableAttributes: ["deactivated", "id", "orgId", "userId"],
      searchableAttributes: ["name", "firstName", "lastName", "subtitle"],
      sortableAttributes: ["createdAt", "name", "firstName", "lastName"],
      displayedAttributes: [
        "avatar",
        "createdAt",
        "deactivated",
        "firstName",
        "id",
        "lastName",
        "name",
        "orgId",
        "subtitle",
        "userId",
      ],
    },
    embedder: {
      name: "members-openai",
      settings: {
        model: "text-embedding-3-small",
        source: "openAi",
        documentTemplate:
          "A workspace member named {{doc.name}}{% if doc.subtitle %}. Profile: {{doc.subtitle}}{% endif %}",
      },
    },
  },
  {
    name: "circles",
    settings: {
      filterableAttributes: ["id", "orgId", "slug"],
      searchableAttributes: ["name", "description", "emoji", "slug"],
      sortableAttributes: ["name"],
      displayedAttributes: ["description", "emoji", "id", "image", "name", "orgId", "slug"],
    },
    embedder: {
      name: "circles-openai",
      settings: {
        model: "text-embedding-3-small",
        source: "openAi",
        documentTemplate:
          "A workspace circle named {{doc.name}}{% if doc.description %}: {{doc.description}}{% endif %}",
      },
    },
  },
  {
    name: "posts",
    settings: {
      foreignKeys: [
        { fieldName: "author", foreignIndexUid: "members" },
        { fieldName: "circle", foreignIndexUid: "circles" },
      ],
      filterableAttributes: ["id", "orgId", "createdAt", "teamId"],
      searchableAttributes: [
        "titleWithoutMarkdown",
        "contentWithoutMarkdown",
        "authorName",
        "betterTitle",
        "summaryWithoutMarkdown",
      ],
      sortableAttributes: ["createdAt"],
      displayedAttributes: [
        "author",
        "betterTitle",
        "content",
        "contentMarkdown",
        "contentWithoutMarkdown",
        "circle",
        "createdAt",
        "id",
        "orgId",
        "summary",
        "summaryWithoutMarkdown",
        "teamId",
        "title",
        "titleMarkdown",
        "titleWithoutMarkdown",
      ],
    },
    embedder: {
      name: "posts-openai",
      settings: {
        model: "text-embedding-3-small",
        source: "openAi",
        documentTemplate:
          "A conversation titled {{doc.titleWithoutMarkdown}}.{% if doc.summaryWithoutMarkdown %} Summary: {{doc.summaryWithoutMarkdown}}.{% endif %} Content: {{doc.contentWithoutMarkdown | truncatewords: 200}}",
      },
    },
  },
  {
    name: "comments",
    settings: {
      foreignKeys: [
        { fieldName: "author", foreignIndexUid: "members" },
        { fieldName: "circle", foreignIndexUid: "circles" },
        { fieldName: "post", foreignIndexUid: "posts" },
      ],
      filterableAttributes: ["id", "orgId", "teamId", "postId", "createdAt"],
      searchableAttributes: ["contentWithoutMarkdown"],
      sortableAttributes: ["createdAt"],
      displayedAttributes: [
        "author",
        "circle",
        "content",
        "contentMarkdown",
        "contentWithoutMarkdown",
        "createdAt",
        "id",
        "orgId",
        "post",
        "postId",
        "teamId",
      ],
    },
    embedder: {
      name: "comments-openai",
      settings: {
        model: "text-embedding-3-small",
        source: "openAi",
        documentTemplate:
          "A conversation reply: {{doc.contentWithoutMarkdown | truncatewords: 100}}",
      },
    },
  },
] as const satisfies ReadonlyArray<MeilisearchIndexDefinition>;
