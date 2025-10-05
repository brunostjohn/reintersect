import { JsonValue } from "@reintersect/database";
import { startSpan } from "@sentry/node";
import { Meilisearch } from "meilisearch";
import { Resource } from "sst";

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
  apiKey: Resource.MEILISEARCH_MASTER_KEY.value,
  httpClient: async (url, fetchOptions) => {
    return startSpan(
      { op: "http.client", name: `${fetchOptions?.method} ${url}` },
      async (span) => {
        if (url instanceof Request) {
          url = url.url;
        }

        if (typeof url === "string") {
          url = new URL(url);
        }

        span.setAttribute("http.request.method", fetchOptions?.method);
        span.setAttribute("server.address", url.toString());
        span.setAttribute("server.port", url.toString());
        span.setAttribute("external.service", "meilisearch");

        const response = await fetch(url, fetchOptions);
        span.setAttribute("http.response.status_code", response.status);
        span.setAttribute(
          "http.response_content_length",
          Number(response.headers.get("content-length"))
        );
        return response;
      }
    );
  },
});
