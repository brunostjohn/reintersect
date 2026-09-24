import { REINTERSECT_EMOJI_NAME } from "@reintersect/effect/schema";
import {
  provisionLinearEmoji,
  readLinearEmoji,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { IntegrationError, IntegrationNotConfiguredCause } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { mapIntegrationFailure, requireAdminOrOwner } from "./integrations.utils";

const READ_EMOJI_OPERATION = "readWorkspaceLinearEmoji";
const PROVISION_EMOJI_OPERATION = "provisionWorkspaceLinearEmoji";
const EMOJI_CONNECT_MESSAGE = "Connect Linear to the workspace before adding the emoji";

interface ActiveLinearIntegration {
  readonly integrationId: string;
  readonly accessToken: string;
}

export const activeLinearIntegration = Effect.fn("integrations.linear.readActive")(function* (
  orgId: string,
  operation: string,
  message: string,
) {
  const workspaceIntegrations = yield* WorkspaceIntegrations;

  yield* workspaceIntegrations.ensureFreshForOrg({ orgId, providers: ["Linear"] });

  const integration = yield* readWorkspaceIntegration({ orgId, provider: "Linear" }).pipe(
    mapIntegrationFailure({ provider: "Linear", operation }),
  );
  const active = Option.flatMap(
    Option.filter(integration, ({ status }) => status === "Active"),
    (row) =>
      Option.map(
        Option.fromNullable(row.linearProviderSpecifics),
        (specifics): ActiveLinearIntegration => ({
          integrationId: row.id,
          accessToken: specifics.accessToken,
        }),
      ),
  );

  return yield* Option.match(active, {
    onNone: () =>
      Effect.fail(
        new IntegrationError({
          message,
          cause: new IntegrationNotConfiguredCause({ provider: "Linear" }),
        }),
      ),
    onSome: Effect.succeed,
  });
});

export const linearEmojiIntegrationHandlers = {
  ReadWorkspaceLinearEmoji: Effect.fn("integrations.readWorkspaceLinearEmoji")(function* () {
    const { org, member } = yield* CurrentPaid;

    yield* requireAdminOrOwner(member);

    const { accessToken } = yield* activeLinearIntegration(
      org.id,
      READ_EMOJI_OPERATION,
      EMOJI_CONNECT_MESSAGE,
    );

    const emoji = yield* readLinearEmoji({ accessToken, name: REINTERSECT_EMOJI_NAME }).pipe(
      mapIntegrationFailure({ provider: "Linear", operation: READ_EMOJI_OPERATION }),
    );

    return { present: Option.isSome(emoji) };
  }),

  ProvisionWorkspaceLinearEmoji: Effect.fn("integrations.provisionWorkspaceLinearEmoji")(
    function* () {
      const { org, member } = yield* CurrentPaid;

      yield* requireAdminOrOwner(member);

      const { accessToken, integrationId } = yield* activeLinearIntegration(
        org.id,
        PROVISION_EMOJI_OPERATION,
        EMOJI_CONNECT_MESSAGE,
      );

      const { present } = yield* provisionLinearEmoji({
        accessToken,
        integrationId,
        memberId: member.id,
        orgId: org.id,
        source: "settings",
      });

      return { present };
    },
  ),
};
