import type { MeiliIndexByName, MeiliIndexName } from "@reintersect/effect/types";
import { Meilisearch } from "meilisearch";
import { env } from "#env";

export type {
  AgentConversationsIndexDocument,
  AgentMessagesIndexDocument,
  CirclesIndexDocument,
  CommentsIndexDocument,
  CommentsSearchDocument,
  MeiliIndexByName,
  MeiliIndexDocument,
  MeiliIndexName,
  MeiliSearchDocument,
  MembersIndexDocument,
  PostsIndexDocument,
  PostsSearchDocument,
} from "@reintersect/effect/types";

export const getMeiliIndex = (indexName: MeiliIndexName) =>
  meili.index<MeiliIndexByName[typeof indexName]>(indexName);

if (!process.env.MEILISEARCH_URL) {
  throw new Error("MEILISEARCH_URL is not set");
}

export const meili = new Meilisearch({
  host: process.env.MEILISEARCH_URL,
  apiKey: process.env.APP_STAGE === "local-dev" ? "masterKey" : env.MEILISEARCH_MASTER_KEY,
});
