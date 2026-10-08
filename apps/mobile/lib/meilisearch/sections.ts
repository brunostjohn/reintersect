import type { HitOf, SearchHit, SearchIndexName } from "./types";
import { isHitOf } from "./types";

const pick = <K extends SearchIndexName>(hits: readonly SearchHit[], index: K) =>
  hits.filter((hit): hit is HitOf<K> => isHitOf(hit, index));

export const buildSearchSections = (hits: readonly SearchHit[] = []) => ({
  circles: pick(hits, "circles"),
  comments: pick(hits, "comments"),
  members: pick(hits, "members"),
  posts: pick(hits, "posts"),
  decisions: pick(hits, "decisions"),
  assets: pick(hits, "assets"),
  assetParts: pick(hits, "assetParts"),
  links: pick(hits, "links"),
  agentConversations: pick(hits, "agentConversations"),
  calls: pick(hits, "calls"),
  importedMessages: pick(hits, "importedMessages"),
});
