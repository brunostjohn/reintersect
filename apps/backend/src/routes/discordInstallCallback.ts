import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { Api } from "#api";
import { connectDiscordInstall } from "#chatImport/discord/connect";
import { DISCORD_IMPORT_LANDING_PATH } from "#chatImport/discord/install";
import { takeDiscordInstallState } from "#chatImport/discord/installSession";
import { sameOriginReturnTo } from "#chatImport/start";

const DEFAULT_LANDING = new URL(DISCORD_IMPORT_LANDING_PATH, appUrl).toString();

const redirectTo = (base: string, search: Readonly<Record<string, string>>) => {
  const url = new URL(base);
  const query = new URLSearchParams([
    ...Array.filter([...url.searchParams], ([key]) => !Object.hasOwn(search, key)),
    ...Object.entries(search),
  ]);

  return HttpServerResponse.redirect(`${url.origin}${url.pathname}?${query}${url.hash}`, {
    status: 302,
  });
};

export const DiscordInstallCallbackApiLive = HttpApiBuilder.group(
  Api,
  "DiscordInstallCallback",
  (handlers) =>
    handlers.handle(
      "discordInstallCallback",
      Effect.fn("chatImport.discord.installCallback")(function* ({ urlParams }) {
        const analytics = yield* AnalyticsService;

        const session = yield* Effect.transposeMapOption(
          urlParams.state,
          takeDiscordInstallState,
        ).pipe(
          Effect.map(Option.flatten),
          Effect.catchTag("RedisError", () => Effect.succeedNone),
        );

        if (Option.isNone(session)) return redirectTo(DEFAULT_LANDING, { chatImport: "expired" });

        const { importId, memberId, orgId, userId, returnTo } = session.value;
        const landing = Option.getOrElse(sameOriginReturnTo(returnTo), () => DEFAULT_LANDING);

        yield* Effect.annotateCurrentSpan("slack_import.id", importId);

        return yield* connectDiscordInstall({
          state: session.value,
          code: urlParams.code,
          error: urlParams.error,
          permissions: urlParams.permissions,
        }).pipe(
          Effect.map((handoff) => redirectTo(landing, { discordHandoff: handoff })),
          Effect.catchTag("DiscordInstallRejected", ({ outcome, reason }) =>
            analytics
              .forSubject({ memberId, orgId, userId })
              .capture("import_failed", {
                import_id: importId,
                provider: "discord",
                stage: "oauth",
                reason,
              })
              .pipe(Effect.as(redirectTo(landing, { chatImport: outcome }))),
          ),
        );
      }),
    ),
);
