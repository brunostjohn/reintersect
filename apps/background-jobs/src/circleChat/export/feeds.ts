import type { ExportFeed, FeedContext, PageRequest } from "./types.ts";
import { Match } from "effect";
import { cardPageRows, cardRecords } from "./cardFeed.ts";
import { cardTaskPageRows, cardTaskRecords } from "./cardTaskFeed.ts";
import { circleStatusPageRows, circleStatusRecords } from "./circleStatusFeed.ts";
import { circleTaskPageRows, circleTaskRecords } from "./circleTaskFeed.ts";
import { correctionPageRows, correctionRecords } from "./correctionFeed.ts";
import { deletionPageRows, deletionRecords } from "./deletionFeed.ts";
import { dmMessagePageRows, dmMessageRecords } from "./dmMessageFeed.ts";
import { dmPairStatePageRows, dmPairStateRecords } from "./dmPairStateFeed.ts";
import { dmTaskPageRows, dmTaskRecords } from "./dmTaskFeed.ts";
import { eventPageRows, eventRecords } from "./eventFeed.ts";
import { messageActPageRows, messageActRecords } from "./messageActFeed.ts";
import { messagePageRows, messageRecords } from "./messageFeed.ts";
import { messageUpdatePageRows, messageUpdateRecords } from "./messageUpdateFeed.ts";
import { placementPageRows, placementRecords } from "./placementFeed.ts";
import { placementInputPageRows, placementInputRecords } from "./placementInputFeed.ts";
import { proactivePageRows, proactiveRecords } from "./proactiveFeed.ts";
import { promiseEventPageRows, promiseEventRecords } from "./promiseEventFeed.ts";
import { whyLinePageRows, whyLineRecords } from "./whyLineFeed.ts";

export const feedPageRows = (feed: ExportFeed, request: PageRequest) =>
  Match.value(feed).pipe(
    Match.when("messages", () => messagePageRows(request)),
    Match.when("message-updates", () => messageUpdatePageRows(request)),
    Match.when("message-acts", () => messageActPageRows(request)),
    Match.when("placements", () => placementPageRows(request)),
    Match.when("placement-inputs", () => placementInputPageRows(request)),
    Match.when("corrections", () => correctionPageRows(request)),
    Match.when("cards", () => cardPageRows(request)),
    Match.when("card-tasks", () => cardTaskPageRows(request)),
    Match.when("circle-tasks", () => circleTaskPageRows(request)),
    Match.when("circle-statuses", () => circleStatusPageRows(request)),
    Match.when("events", () => eventPageRows(request)),
    Match.when("proactive", () => proactivePageRows(request)),
    Match.when("why-lines", () => whyLinePageRows(request)),
    Match.when("dm-messages", () => dmMessagePageRows(request)),
    Match.when("dm-tasks", () => dmTaskPageRows(request)),
    Match.when("dm-pair-states", () => dmPairStatePageRows(request)),
    Match.when("promise-events", () => promiseEventPageRows(request)),
    Match.when("deletions", () => deletionPageRows(request)),
    Match.exhaustive,
  );

export interface FeedRecordsOptions {
  readonly feed: ExportFeed;
  readonly ids: ReadonlyArray<string>;
  readonly context: FeedContext;
}

export const feedRecords = ({ feed, ids, context }: FeedRecordsOptions) =>
  Match.value(feed).pipe(
    Match.when("messages", () => messageRecords(ids, context)),
    Match.when("message-updates", () => messageUpdateRecords(ids, context)),
    Match.when("message-acts", () => messageActRecords(ids, context)),
    Match.when("placements", () => placementRecords(ids, context)),
    Match.when("placement-inputs", () => placementInputRecords(ids, context)),
    Match.when("corrections", () => correctionRecords(ids, context)),
    Match.when("cards", () => cardRecords(ids, context)),
    Match.when("card-tasks", () => cardTaskRecords(ids, context)),
    Match.when("circle-tasks", () => circleTaskRecords(ids, context)),
    Match.when("circle-statuses", () => circleStatusRecords(ids, context)),
    Match.when("events", () => eventRecords(ids, context)),
    Match.when("proactive", () => proactiveRecords(ids, context)),
    Match.when("why-lines", () => whyLineRecords(ids, context)),
    Match.when("dm-messages", () => dmMessageRecords(ids, context)),
    Match.when("dm-tasks", () => dmTaskRecords(ids, context)),
    Match.when("dm-pair-states", () => dmPairStateRecords(ids, context)),
    Match.when("promise-events", () => promiseEventRecords(ids, context)),
    Match.when("deletions", () => deletionRecords(ids)),
    Match.exhaustive,
  );
