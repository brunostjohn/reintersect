import type { ReintersectSearchResult } from "#services/reintersectSearch/types";

export const searchResultId = (result: ReintersectSearchResult) => {
  if (result.kind === "chatMessage") return result.messageId;
  if (result.kind === "story") return result.storyId;

  return result.id;
};
