import type { ReintersectSearchKind, StorySearchReach } from "#services/reintersectSearch/types";
import { appObjectsAccessFilter, callsAccessFilter } from "@reintersect/effect/services";
import {
  EMBEDDER_NAME_BY_INDEX,
  IMPORTED_MESSAGES_SEMANTIC_RATIO,
} from "@reintersect/effect/types";
import { Array, Option, pipe } from "effect";
import { appInstallObjectsFilter } from "#jobs/meilisearch/appObjectDocuments";

const SEARCH_RANKING_SCORE_THRESHOLD = 0.1;
const SEARCH_SEMANTIC_RATIO = 0.5;
const PART_EXCERPT_WORDS = 60;
const CALL_MOMENT_EXCERPT_WORDS = 40;
const STORY_EXCERPT_WORDS = 80;

interface BuildSearchQueriesOptions {
  readonly appInstallIds?: ReadonlyArray<string>;
  readonly circleIds: ReadonlyArray<string>;
  readonly directMessageParticipants?: ReadonlyArray<string>;
  readonly keywordOnly: boolean;
  readonly kinds: ReadonlyArray<ReintersectSearchKind>;
  readonly memberFiles?: boolean;
  readonly memberId: string;
  readonly orgId: string;
  readonly query: string;
  readonly storyReach?: StorySearchReach;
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

type FileFilterOptions = Pick<
  BuildSearchQueriesOptions,
  "circleIds" | "memberFiles" | "memberId" | "orgId"
>;

const fileFilter = ({ circleIds, memberFiles = true, memberId, orgId }: FileFilterOptions) => {
  const circles = JSON.stringify(circleIds);
  const member = JSON.stringify(memberId);
  const hasCircles = Array.isNonEmptyReadonlyArray(circleIds);
  const circleArms = hasCircles ? [`teamId IN ${circles}`] : [];
  const sharedCircleArms = hasCircles && memberFiles ? [`sharedWithCircles IN ${circles}`] : [];
  const memberArms = memberFiles
    ? [`ownerMemberId = ${member}`, `sharedWithMembers = ${member}`]
    : [];

  return pipe(
    [...circleArms, ...sharedCircleArms, ...memberArms],
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.map((arms) => `orgId = ${JSON.stringify(orgId)} AND (${arms.join(" OR ")})`),
  );
};

const peopleFilter = (orgId: string) => `orgId = ${JSON.stringify(orgId)} AND deactivated = false`;

const partSearchQuery = ({ keywordOnly, query, ...options }: BuildSearchQueriesOptions) =>
  Option.map(fileFilter(options), (filter) => ({
    indexUid: "assetParts",
    q: query,
    filter,
    distinct: "fileUploadId",
    rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
    attributesToCrop: ["text"],
    cropLength: PART_EXCERPT_WORDS,
    attributesToRetrieve: ["fileUploadId", "id", "kind", "label", "number", "startMs"],
    ...hybrid(EMBEDDER_NAME_BY_INDEX.assetParts, keywordOnly),
  }));

const importedMessageSearchQuery = ({
  circleIds,
  keywordOnly,
  orgId,
  query,
}: BuildSearchQueriesOptions) => ({
  indexUid: "importedMessages",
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
          embedder: EMBEDDER_NAME_BY_INDEX.importedMessages,
          semanticRatio: IMPORTED_MESSAGES_SEMANTIC_RATIO,
        },
      }),
});

const callSearchQuery = ({ circleIds, keywordOnly, orgId, query }: BuildSearchQueriesOptions) => ({
  indexUid: "calls",
  q: query,
  filter: callsAccessFilter({ circleIds, orgId }),
  rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
  attributesToCrop: ["text"],
  cropLength: CALL_MOMENT_EXCERPT_WORDS,
  attributesToRetrieve: [
    "callId",
    "createdAt",
    "id",
    "kind",
    "messageId",
    "postId",
    "segmentSeq",
    "speakerName",
    "speakerProbable",
    "summaryKind",
    "teamSlug",
    "text",
    "title",
  ],
  ...hybrid(EMBEDDER_NAME_BY_INDEX.calls, keywordOnly),
});

interface AppObjectSearchQueryOptions
  extends Pick<
    BuildSearchQueriesOptions,
    "circleIds" | "keywordOnly" | "memberFiles" | "memberId" | "orgId" | "query"
  > {
  readonly installIds: Array.NonEmptyReadonlyArray<string>;
}

const appObjectSearchQuery = ({
  circleIds,
  installIds,
  keywordOnly,
  memberFiles = true,
  memberId,
  orgId,
  query,
}: AppObjectSearchQueryOptions) => ({
  indexUid: "appObjects",
  q: query,
  filter: `${appObjectsAccessFilter({
    circleIds,
    devMemberId: memberFiles ? memberId : undefined,
    orgId,
  })} AND ${appInstallObjectsFilter(installIds)}`,
  rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
  attributesToCrop: ["body"],
  cropLength: 80,
  attributesToRetrieve: ["externalId", "id", "installId", "kind", "subtitle", "title", "url"],
  ...hybrid(EMBEDDER_NAME_BY_INDEX.appObjects, keywordOnly),
});

interface DirectMessageSearchQueryOptions
  extends Pick<BuildSearchQueriesOptions, "keywordOnly" | "orgId" | "query"> {
  readonly participants: Array.NonEmptyReadonlyArray<string>;
}

const directMessageSearchQuery = ({
  participants,
  keywordOnly,
  orgId,
  query,
}: DirectMessageSearchQueryOptions) => ({
  indexUid: "directMessages",
  q: query,
  filter: Array.join(
    [
      `orgId = ${JSON.stringify(orgId)}`,
      ...Array.map(
        participants,
        (memberId) => `participantMemberIds = ${JSON.stringify(memberId)}`,
      ),
    ],
    " AND ",
  ),
  rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
  attributesToCrop: ["text"],
  cropLength: 80,
  attributesToRetrieve: ["authorName", "createdAt", "id", "text"],
  ...hybrid(EMBEDDER_NAME_BY_INDEX.directMessages, keywordOnly),
});

interface StorySearchQueryOptions
  extends Pick<BuildSearchQueriesOptions, "keywordOnly" | "memberId" | "orgId" | "query"> {
  readonly reach: StorySearchReach;
}

const storySearchQuery = ({
  keywordOnly,
  memberId,
  orgId,
  query,
  reach,
}: StorySearchQueryOptions) => ({
  indexUid: "stories",
  q: query,
  filter:
    reach === "reader"
      ? `orgId = ${JSON.stringify(orgId)} AND (workspace = true OR readerMemberIds = ${JSON.stringify(memberId)})`
      : `orgId = ${JSON.stringify(orgId)} AND gate IS NULL`,
  rankingScoreThreshold: SEARCH_RANKING_SCORE_THRESHOLD,
  attributesToCrop: ["text"],
  cropLength: STORY_EXCERPT_WORDS,
  attributesToRetrieve: ["gate", "id", "storyId"],
  ...hybrid(EMBEDDER_NAME_BY_INDEX.stories, keywordOnly),
});

const indexSearchQueries = ({
  circleIds,
  keywordOnly,
  kinds,
  memberFiles,
  memberId,
  orgId,
  query,
}: BuildSearchQueriesOptions) =>
  pipe(
    kinds,
    Array.filter(
      (kind) =>
        kind !== "importedMessage" &&
        kind !== "call" &&
        kind !== "directMessage" &&
        kind !== "appObject" &&
        kind !== "story",
    ),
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
        return Option.map(fileFilter({ circleIds, memberFiles, memberId, orgId }), (filter) => ({
          indexUid: "assets",
          q: query,
          filter,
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
        }));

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
  const searchesImported =
    Array.contains(options.kinds, "importedMessage") &&
    Array.isNonEmptyReadonlyArray(options.circleIds);
  const searchesCalls =
    Array.contains(options.kinds, "call") && Array.isNonEmptyReadonlyArray(options.circleIds);
  const directMessages = pipe(
    Option.fromNullable(options.directMessageParticipants),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.filter(() => Array.contains(options.kinds, "directMessage")),
  );
  const appInstallIds = pipe(
    Option.fromNullable(options.appInstallIds),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.filter(() => Array.contains(options.kinds, "appObject")),
  );
  const storyReach = pipe(
    Option.fromNullable(options.storyReach),
    Option.filter(() => Array.contains(options.kinds, "story")),
  );

  return [
    ...indexSearchQueries(options),
    ...(searchesFiles ? Option.toArray(partSearchQuery(options)) : []),
    ...(searchesImported ? [importedMessageSearchQuery(options)] : []),
    ...(searchesCalls ? [callSearchQuery(options)] : []),
    ...Option.toArray(
      Option.map(directMessages, (participants) =>
        directMessageSearchQuery({ ...options, participants }),
      ),
    ),
    ...Option.toArray(
      Option.map(appInstallIds, (installIds) => appObjectSearchQuery({ ...options, installIds })),
    ),
    ...Option.toArray(Option.map(storyReach, (reach) => storySearchQuery({ ...options, reach }))),
  ];
};
