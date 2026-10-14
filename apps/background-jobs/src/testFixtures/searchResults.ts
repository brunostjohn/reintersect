import type { ReintersectSearchResult } from "#services/reintersectSearch/types";

export const searchResultId = (result: ReintersectSearchResult) =>
  result.kind === "chatMessage" ? result.messageId : result.id;
