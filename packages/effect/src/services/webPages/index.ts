import type {
  RecordWebPageCrawlOptions,
  RecordWebPageFailureOptions,
  SeedWebPageOptions,
  StoredWebPageContent,
  WebPageCrawlImage,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { isWebPageGone } from "#links/index";
import { webRef } from "#schema/connectorEvents";
import { snapshotOfReferenceDetails } from "#schema/connectorResourceProjection";
import { webReferenceDetailsOfPage } from "./details";

export type * from "./types";
export * from "./details";

const WITH_FAVICON = { favicon: true } as const;

const imageColumns = (image: WebPageCrawlImage | null | undefined, storedKey: string | null) =>
  image === undefined
    ? {}
    : {
        imageSourceUrl: image?.sourceUrl ?? null,
        imageKey: image?.key ?? null,
        imageWidth: image?.width ?? null,
        imageHeight: image?.height ?? null,
        ...((image?.key ?? null) === storedKey ? {} : { imageTransformedAt: null }),
      };

export class WebPages extends Effect.Service<WebPages>()("WebPages", {
  effect: Effect.gen(function* () {
    const db = yield* PrismaService;

    return {
      read: Effect.fn("WebPages.read")(function* (normalizedUrl: string) {
        const page = yield* db.webPage.findUnique({
          where: { normalizedUrl },
          include: WITH_FAVICON,
        });

        return Option.fromNullable(page);
      }),
      seed: Effect.fn("WebPages.seed")(function* ({
        normalizedUrl,
        publishedAt,
        title,
        url,
      }: SeedWebPageOptions) {
        return yield* db.webPage.upsert({
          where: { normalizedUrl },
          create: {
            normalizedUrl,
            url,
            seedTitle: title ?? null,
            seedPublishedAt: publishedAt ?? null,
          },
          update: {},
          include: WITH_FAVICON,
        });
      }),
      recordCrawl: Effect.fn("WebPages.recordCrawl")(function* ({
        content,
        contentHash,
        faviconId,
        id,
        image,
        meta,
      }: RecordWebPageCrawlOptions) {
        const stored = yield* db.webPage.findUniqueOrThrow({
          where: { id },
          select: { contentHash: true, imageKey: true, version: true },
        });
        const fetchedAt = new Date(yield* Clock.currentTimeMillis);
        const version = stored.contentHash === contentHash ? stored.version : stored.version + 1;

        yield* Effect.annotateCurrentSpan({ "web_page.id": id, "web_page.version": version });

        return yield* db.$transaction(
          Effect.gen(function* () {
            const page = yield* db.webPage.update({
              where: { id },
              data: {
                ...meta,
                ...imageColumns(image, stored.imageKey),
                ...(faviconId === undefined ? {} : { faviconId }),
                contentHash,
                version,
                attempts: 0,
                status: "Ready",
                failure: null,
                upstreamStatus: null,
                fetchedAt,
              },
              include: WITH_FAVICON,
            });

            yield* Option.match(Option.fromNullable(content), {
              onNone: () => db.webPageContent.deleteMany({ where: { webPageId: id } }),
              onSome: (body) =>
                db.webPageContent.upsert({
                  where: { webPageId: id },
                  create: { webPageId: id, version, ...body, fetchedAt },
                  update: { version, ...body, fetchedAt },
                }),
            });

            return page;
          }),
        );
      }),
      recordFailure: Effect.fn("WebPages.recordFailure")(function* ({
        failure,
        id,
        upstreamStatus,
      }: RecordWebPageFailureOptions) {
        const fetchedAt = new Date(yield* Clock.currentTimeMillis);

        return yield* db.webPage.update({
          where: { id },
          data: {
            status: "Failed",
            failure,
            upstreamStatus: upstreamStatus ?? null,
            fetchedAt,
            attempts: { increment: 1 },
          },
          include: WITH_FAVICON,
        });
      }),
      readContent: Effect.fn("WebPages.readContent")(function* (webPageId: string) {
        const content = yield* db.webPageContent.findUnique({
          where: { webPageId },
          select: {
            text: true,
            source: true,
            version: true,
            truncated: true,
            summaryShort: true,
            summaryText: true,
          },
        });

        return Option.map(
          Option.fromNullable(content),
          (row): StoredWebPageContent => ({
            text: row.text,
            source: row.source,
            version: row.version,
            truncated: row.truncated,
            summaryShort: row.summaryShort,
            summaryText: row.summaryText,
          }),
        );
      }),
      fanOut: Effect.fn("WebPages.fanOut")(function* (webPageId: string) {
        const stored = yield* db.webPage.findUnique({
          where: { id: webPageId },
          include: WITH_FAVICON,
        });

        if (stored === null) return [];

        const details = webReferenceDetailsOfPage(stored, stored.favicon);
        const snapshot = snapshotOfReferenceDetails(details);
        const now = new Date(yield* Clock.currentTimeMillis);

        yield* db.$transaction(
          Effect.gen(function* () {
            yield* db.connectorResource.updateMany({
              where: { externalRef: webRef(stored.normalizedUrl), webPageId: null },
              data: { webPageId },
            });
            yield* db.connectorResource.updateMany({
              where: { webPageId },
              data: {
                ...snapshot,
                syncedAt: details.crawlStatus === "pending" ? null : now,
                goneAt: isWebPageGone(stored) ? now : null,
              },
            });
          }),
        );

        const affected = yield* db.connectorResource.findMany({
          where: { webPageId },
          select: { organizationId: true, externalRef: true },
        });

        yield* Effect.annotateCurrentSpan({
          "web_page.id": webPageId,
          "web_page.fan_out": affected.length,
        });

        return affected;
      }),
    };
  }),
}) {}
