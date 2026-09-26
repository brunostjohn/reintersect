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
              onNone: () => pages.seed({ normalizedUrl: target.identifier, url: target.url }),
              onSome: Effect.succeed,
            }),
          ),
          Effect.tapError((error) =>
            Effect.logWarning("Could not read the saved web page", { cause: error._tag }),
          ),
          Effect.mapError(
            () => new ExternalReferenceUnavailable({ message: "Unable to read the saved page" }),
          ),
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
