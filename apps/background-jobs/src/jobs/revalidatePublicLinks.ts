import { hashSecret } from "@reintersect/effect/calls";
import { shareUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { RevalidatePublicLinksDefinition } from "#jobDefinitions/revalidatePublicLinks";
import { implementJob } from "#lib/jobs/index";
import {
  REVALIDATE_CONCURRENCY,
  revalidateSharePage,
  sharedIsrBypassToken,
} from "#lib/shareAppRevalidation";
import { publicLinkRevalidationUrls } from "#publicLinks/revalidation";

export const RevalidatePublicLinks = implementJob(RevalidatePublicLinksDefinition, {
  run: Effect.fn("RevalidatePublicLinksJob.run")(function* ({ links }) {
    const bypassToken = yield* Effect.orDie(sharedIsrBypassToken);

    if (Option.isNone(bypassToken)) {
      return yield* Effect.logDebug(
        "Skipped public link revalidation because SHARED_ISR_BYPASS_TOKEN is not set",
        { linkCount: links.length },
      );
    }

    yield* Effect.forEach(
      links,
      (link) => {
        const logContext = { linkKind: link.kind, tokenHash: hashSecret(link.token).slice(0, 12) };

        return revalidateSharePage({
          urls: publicLinkRevalidationUrls({ origin: shareUrl, ...link }),
          bypassToken: bypassToken.value,
          logContext,
        }).pipe(
          Effect.tap((outcomes) =>
            Effect.logInfo("Revalidated a public link", { ...logContext, outcomes }),
          ),
        );
      },
      { concurrency: REVALIDATE_CONCURRENCY, discard: true },
    );
  }),
});
