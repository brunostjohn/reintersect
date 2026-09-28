import type { ReintersectSearchKind } from "#services/reintersectSearch/types";
import { EMBEDDER_NAME_BY_INDEX, SLACK_MESSAGES_SEMANTIC_RATIO } from "@reintersect/effect/types";
import { Array, Option, pipe } from "effect";

const SEARCH_RANKING_SCORE_THRESHOLD = 0.1;
const SEARCH_SEMANTIC_RATIO = 0.5;
const PART_EXCERPT_WORDS = 60;

interface BuildSearchQueriesOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly keywordOnly: boolean;
  readonly kinds: ReadonlyArray<ReintersectSearchKind>;
  readonly memberId: string;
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

interface FileFilterOptions {
  readonly circleIds: ReadonlyArray<string>;
  readonly memberId: string;
  readonly orgId: string;
}

const fileFilter = ({ circleIds, memberId, orgId }: FileFilterOptions) => {
  const member = JSON.stringify(memberId);
  const memberArms = [`ownerMemberId = ${member}`, `sharedWithMembers = ${member}`];
  const circleArms = Array.isNonEmptyReadonlyArray(circleIds)
    ? [
        `teamId IN ${JSON.stringify(circleIds)}`,
        `sharedWithCircles IN ${JSON.stringify(circleIds)}`,
      ]
    : [];

  return `orgId = ${JSON.stringify(orgId)} AND (${[...circleArms, ...memberArms].join(" OR ")})`;
};

const peopleFilter = (orgId: string) => `orgId = ${JSON.stringify(orgId)} AND deactivated = false`;

const partSearchQuery = ({
  circleIds,
  keywordOnly,
  memberId,
  orgId,
  query,
}: BuildSearchQueriesOptions) => ({
  indexUid: "assetParts",
  q: query,
  filter: fileFilter({ circleIds, memberId, orgId }),
  distinct: "fileUploadId",
  rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
  attributesToCrop: ["text"],
  cropLength: PART_EXCERPT_WORDS,
  attributesToRetrieve: ["fileUploadId", "id", "kind", "label", "number", "startMs"],
  ...hybrid(EMBEDDER_NAME_BY_INDEX.assetParts, keywordOnly),
});

const slackMessageSearchQuery = ({
  circleIds,
  keywordOnly,
  orgId,
  query,
}: BuildSearchQueriesOptions) => ({
  indexUid: "slackMessages",
  q: query,
  filter: contentFilter(orgId, circleIds),
  rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
  attributesToCrop: ["text", "threadText"],
  cropLength: 80,
  attributesToRetrieve: ["id", "teamId", "text", "threadText"],
  ...(keywordOnly
    ? {}
    : {
        hybrid: {
          embedder: EMBEDDER_NAME_BY_INDEX.slackMessages,
          semanticRatio: SLACK_MESSAGES_SEMANTIC_RATIO,
        },
      }),
});

const indexSearchQueries = ({
  circleIds,
  keywordOnly,
  kinds,
  memberId,
  orgId,
  query,
}: BuildSearchQueriesOptions) =>
  pipe(
    kinds,
    Array.filter((kind) => kind !== "slackMessage"),
    Array.filterMap((kind) => {
      if (kind === "person") {
        return Option.some({
          indexUid: "members",
          q: query,
          filter: peopleFilter(orgId),
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          attributesToRetrieve: ["id", "name", "subtitle"],
          ...hybrid(EMBEDDER_NAME_BY_INDEX.members, keywordOnly),
        });
      }

      if (kind === "file")
        return Option.some({
          indexUid: "assets",
          q: query,
          filter: fileFilter({ circleIds, memberId, orgId }),
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          attributesToCrop: ["caption", "ocrText", "extractedText"],
          cropLength: 80,
          attributesToRetrieve: [
            "caption",
            "commentId",
            "conversationId",
            "createdAt",
            "fileName",
            "id",
            "kind",
            "mimeType",
            "postId",
            "source",
            "teamId",
          ],
          ...hybrid(EMBEDDER_NAME_BY_INDEX.assets, keywordOnly),
        });

      if (circleIds.length === 0) return Option.none();

      if (kind === "circle")
        return Option.some({
          indexUid: "circles",
          q: query,
          filter: circleFilter(orgId, circleIds),
          rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
          attributesToRetrieve: ["description", "emoji", "id", "name", "slug"],
          ...hybrid(EMBEDDER_NAME_BY_INDEX.circles, keywordOnly),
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
          ...hybrid(EMBEDDER_NAME_BY_INDEX.posts, keywordOnly),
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
          ...hybrid(EMBEDDER_NAME_BY_INDEX.comments, keywordOnly),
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
        ...hybrid(EMBEDDER_NAME_BY_INDEX.decisions, keywordOnly),
      });
    }),
  );

export const buildSearchQueries = (options: BuildSearchQueriesOptions) => {
  const searchesFiles = Array.contains(options.kinds, "file");
  const searchesSlack =
    Array.contains(options.kinds, "slackMessage") &&
    Array.isNonEmptyReadonlyArray(options.circleIds);

  return [
    ...indexSearchQueries(options),
    ...(searchesFiles ? [partSearchQuery(options)] : []),
    ...(searchesSlack ? [slackMessageSearchQuery(options)] : []),
  ];
};
