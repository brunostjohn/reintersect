import type { WebPageRow } from "#services/webPages/index";
import type { ResolveWebReferenceOptions } from "./types";
import { Clock, Effect, Option } from "effect";
import { isWebPageGone, webPageFreshness } from "#links/index";
import {
  ExternalReferenceNotFound,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import { WebPages, webReferenceDetailsOfPage } from "#services/webPages/index";
import { WebPageCrawlScheduler } from "./scheduler";

export * from "./scheduler";
export * from "./types";

const PAGE_MISSING = "This page is no longer available";

const resolutionOf = (page: WebPageRow, now: Date) => {
  const freshness = webPageFreshness(page, now);

  return {
    freshness,
    gone: isWebPageGone(page),
    schedule: freshness === "stale" || freshness === "retryable",
  };
};

const unreadableAsUnavailable = <A, E extends { readonly _tag: string }, R>(
  read: Effect.Effect<A, E, R>,
) =>
  read.pipe(
    Effect.tapError((error) =>
      Effect.logWarning("Could not read the saved web page", { cause: error._tag }),
    ),
    Effect.mapError(
      () => new ExternalReferenceUnavailable({ message: "Unable to read the saved page" }),
    ),
  );

export const webReferenceStartsCrawl = Effect.fn("WebReferences.startsCrawl")(function* (
  normalizedUrl: string,
) {
  const pages = yield* WebPages;

  const page = yield* unreadableAsUnavailable(pages.read(normalizedUrl));
  const now = new Date(yield* Clock.currentTimeMillis);

  return Option.match(page, {
    onNone: () => true,
    onSome: (row) => row.status !== "Pending" && resolutionOf(row, now).schedule,
  });
});

export class WebReferences extends Effect.Service<WebReferences>()("WebReferences", {
  effect: Effect.gen(function* () {
    const pages = yield* WebPages;
    const scheduler = yield* WebPageCrawlScheduler;

    return {
      resolve: Effect.fn("WebReferences.resolve")(function* ({
        orgId,
        requestedBy,
        target,
        trigger,
      }: ResolveWebReferenceOptions) {
        const page = yield* pages.read(target.identifier).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () =>
                pages
                  .seed({ normalizedUrl: target.identifier, url: target.url })
                  .pipe(
                    Effect.catchTag("PrismaUniqueConstraintError", () =>
                      pages.read(target.identifier).pipe(Effect.flatten),
                    ),
                  ),
              onSome: Effect.succeed,
            }),
          ),
          unreadableAsUnavailable,
        );
        const now = new Date(yield* Clock.currentTimeMillis);
        const resolution = resolutionOf(page, now);

        yield* Effect.annotateCurrentSpan({
          "organization.id": orgId,
          "web_page.id": page.id,
          "web_page.status": page.status,
          "web_page.freshness": resolution.freshness,
          "web_reference.trigger": trigger,
        });
        yield* scheduler
          .scheduleCrawl({
            normalizedUrl: page.normalizedUrl,
            trigger,
            ...(requestedBy === undefined ? {} : { requestedBy }),
          })
          .pipe(Effect.when(() => resolution.schedule));

        if (resolution.gone) return yield* new ExternalReferenceNotFound({ message: PAGE_MISSING });

        return webReferenceDetailsOfPage(page, page.favicon);
      }),
    };
  }),
}) {}
