import type { ReintersectSearchKind } from "#services/reintersectSearch/types";
import { Array, Option, pipe } from "effect";

const SEARCH_RANKING_SCORE_THRESHOLD = 0.1;
const SEARCH_SEMANTIC_RATIO = 0.5;

interface BuildSearchQueriesOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly keywordOnly: boolean;
  readonly kinds: ReadonlyArray<ReintersectSearchKind>;
  readonly orgId: string;
  readonly query: string;
}

const hybrid = (embedder: string, keywordOnly: boolean) =>
  keywordOnly
    ? {}
    : {
        hybrid: {
          embedder,
          semanticRatio: SEARCH_SEMANTIC_RATIO,
        },
      };

const contentFilter = (orgId: string, circleIds: ReadonlyArray<string>) =>
  `orgId = ${JSON.stringify(orgId)} AND teamId IN ${JSON.stringify(circleIds)}`;

const circleFilter = (orgId: string, circleIds: ReadonlyArray<string>) =>
  `orgId = ${JSON.stringify(orgId)} AND id IN ${JSON.stringify(circleIds)}`;

const peopleFilter = (orgId: string) => `orgId = ${JSON.stringify(orgId)} AND deactivated = false`;

export const buildSearchQueries = ({
  circleIds,
  keywordOnly,
  kinds,
  orgId,
  query,
}: BuildSearchQueriesOptions) =>
  pipe(
    kinds,
    Array.filterMap((kind) => {
      if (kind === "person") {
        return Option.some({
          indexUid: "members",
          q: query,
          filter: peopleFilter(orgId),
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          attributesToRetrieve: ["id", "name", "subtitle"],
          ...hybrid("members-openai", keywordOnly),
        });
      }

      if (circleIds.length === 0) return Option.none();

      if (kind === "circle")
        return Option.some({
          indexUid: "circles",
          q: query,
          filter: circleFilter(orgId, circleIds),
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          attributesToRetrieve: ["description", "emoji", "id", "name", "slug"],
          ...hybrid("circles-openai", keywordOnly),
        });

      if (kind === "conversation")
        return Option.some({
          indexUid: "posts",
          q: query,
          filter: contentFilter(orgId, circleIds),
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          attributesToCrop: ["contentWithoutMarkdown", "summaryWithoutMarkdown"],
          cropLength: 80,
          attributesToRetrieve: [
            "authorName",
            "betterTitle",
            "contentWithoutMarkdown",
            "createdAt",
            "id",
            "summaryWithoutMarkdown",
            "teamId",
            "titleWithoutMarkdown",
          ],
          ...hybrid("posts-openai", keywordOnly),
        });

      if (kind === "reply")
        return Option.some({
          indexUid: "comments",
          q: query,
          filter: contentFilter(orgId, circleIds),
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          attributesToCrop: ["contentWithoutMarkdown"],
          cropLength: 80,
          attributesToRetrieve: [
            "author",
            "contentWithoutMarkdown",
            "createdAt",
            "id",
            "postId",
            "teamId",
          ],
          ...hybrid("comments-openai", keywordOnly),
        });

      return Option.some({
        indexUid: "decisions",
        q: query,
        filter: contentFilter(orgId, circleIds),
        rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
        attributesToCrop: ["context", "summary"],
        cropLength: 80,
        attributesToRetrieve: [
          "context",
          "decidedAt",
          "id",
          "postId",
          "summary",
          "teamId",
          "title",
        ],
        ...hybrid("decisions-openai", keywordOnly),
      });
    }),
  );
