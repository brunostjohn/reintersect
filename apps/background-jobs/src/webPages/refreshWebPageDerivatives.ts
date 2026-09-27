import { Effect, Option } from "effect";
import { WebPageSummaryScheduler } from "#services/webPageSummaryScheduling";
import { deriveWebPageParts } from "#webPages/deriveWebPageParts";

export const refreshWebPageDerivatives = Effect.fn("webPages.refreshDerivatives")(function* (
  webPageId: string,
) {
  const summaries = yield* WebPageSummaryScheduler;

  const derived = yield* deriveWebPageParts(webPageId);

  yield* Option.match(
    Option.filter(derived, ({ sections }) => sections.length > 0),
    {
      onNone: () => Effect.void,
      onSome: ({ version }) => summaries.scheduleSummary({ webPageId, version }),
    },
  );
});
