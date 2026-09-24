import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { REINTERSECT_EMOJI_NAME, REINTERSECT_EMOJI_SHORTCODE } from "@reintersect/effect/schema";
import {
  readLinearEmoji,
  readWorkspaceIntegration,
  reintersectEmojiImageTag,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Match, Option } from "effect";

const NO_TITLE_PREFIX = "";

const linearTitlePrefix = Effect.fn("memory.writeBack.linearTitlePrefix")(function* (
  organizationId: string,
) {
  const integrations = yield* WorkspaceIntegrations;

  yield* integrations.ensureFreshForOrg({ orgId: organizationId, providers: ["Linear"] });

  const integration = yield* readWorkspaceIntegration({
    orgId: organizationId,
    provider: "Linear",
  }).pipe(Effect.map(Option.filter(({ status }) => status === "Active")));
  const emojiId = Option.flatMapNullable(integration, (row) => row.metadata?.linear?.emojiId);
  const accessToken = Option.flatMapNullable(
    integration,
    (row) => row.linearProviderSpecifics?.accessToken,
  );

  if (Option.isNone(emojiId) || Option.isNone(accessToken)) return NO_TITLE_PREFIX;

  const present = yield* readLinearEmoji({
    accessToken: accessToken.value,
    name: REINTERSECT_EMOJI_NAME,
  }).pipe(
    Effect.map(Option.isSome),
    Effect.catchAll((error) =>
      Effect.logWarning("Could not check the Linear custom emoji", { organizationId, error }).pipe(
        Effect.as(true),
      ),
    ),
  );

  return present ? REINTERSECT_EMOJI_SHORTCODE : NO_TITLE_PREFIX;
});

export interface WriteBackTitlePrefixOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

export const writeBackTitlePrefix = Effect.fn("memory.writeBack.titlePrefix")(
  ({ event, organizationId }: WriteBackTitlePrefixOptions) =>
    Match.value(event.provider).pipe(
      Match.when("github", () => reintersectEmojiImageTag),
      Match.when("granola", () => Effect.succeed(NO_TITLE_PREFIX)),
      Match.when("linear", () => linearTitlePrefix(organizationId)),
      Match.exhaustive,
    ),
);
