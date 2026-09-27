import type { WebPageFailureValue } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { webRef } from "@reintersect/effect/schema";
import { CurrentUser, WebPages, WebReferences } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { WebPageCrawlSchedulerLive } from "#services/webPageCrawlScheduler";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

export const WEB_PAGE_CALLER = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

export const WEB_PAGE_FETCHED_AT = new Date("2026-09-26T09:00:00.000Z");

export interface SeedWebPageOptions {
  readonly url: string;
  readonly text?: string;
  readonly title?: string;
  readonly status?: "Pending" | "Ready" | "Failed";
  readonly failure?: WebPageFailureValue;
  readonly version?: number;
  readonly summaryText?: string;
  readonly summaryShort?: string;
  readonly reference?: boolean;
}

export const seedWebPage = Effect.fn("testFixtures.seedWebPage")(function* ({
  failure,
  reference = true,
  status = "Ready",
  summaryShort = "",
  summaryText = "",
  text,
  title,
  url,
  version = 1,
}: SeedWebPageOptions) {
  const db = yield* PrismaService;

  const page = yield* db.webPage.create({
    data: {
      normalizedUrl: url,
      url,
      status,
      failure: failure ?? null,
      title: title ?? null,
      version,
      fetchedAt: status === "Pending" ? null : WEB_PAGE_FETCHED_AT,
    },
  });

  if (text !== undefined) {
    yield* db.webPageContent.create({
      data: {
        webPageId: page.id,
        version,
        text,
        source: "readability",
        truncated: false,
        fetchedAt: WEB_PAGE_FETCHED_AT,
        summaryText,
        summaryShort,
        summarizedVersion: summaryText.length > 0 ? version : 0,
      },
    });
  }
  if (reference) {
    yield* db.connectorResource.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Web",
        externalRef: webRef(url),
        url,
        title: title ?? "",
        description: "",
        details: {},
        webPageId: page.id,
      },
    });
  }

  return page;
});

export const webPageToolLayer = () => {
  const dbLayer = createAllDbsLayer({ seed: true });
  const pagesLayer = WebPages.Default.pipe(Layer.provide(dbLayer));

  return Layer.mergeAll(
    dbLayer,
    BackgroundJobsTestLayer,
    Layer.succeed(CurrentUser, WEB_PAGE_CALLER),
    WebReferences.Default.pipe(
      Layer.provide(pagesLayer),
      Layer.provide(WebPageCrawlSchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer))),
    ),
  );
};
