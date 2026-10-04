import type { ChatImport } from "@reintersect/database/generatedClient";
import type { SlackOAuthHandoff } from "./oauthSession";
import { PrismaService } from "@reintersect/database";
import {
  ChatImportStateError,
  ChatImportWorkspaceMismatchError,
  SlackOAuthHandoffInvalidError,
} from "@reintersect/effect/errors";
import { Effect, Option } from "effect";
import { loadImportForAdmin } from "#chatImport/access";
import { DbError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { slackImportTokens } from "./oauthSession";

const SLACK_RECONNECT_STEP = "announce";

export const reconnectsSlackBot = ({
  status,
  provider,
  source,
  wizardStep,
}: Pick<ChatImport, "status" | "provider" | "source" | "wizardStep">) =>
  status === "active" &&
  provider === "slack" &&
  source === "oauth" &&
  wizardStep === SLACK_RECONNECT_STEP;

export const completeSlackReconnect = Effect.fn("chatImport.slack.completeReconnect")(function* (
  handoff: SlackOAuthHandoff,
) {
  const db = yield* PrismaService;
  const paid = yield* CurrentPaid;

  if (handoff.memberId !== paid.member.id || handoff.orgId !== paid.org.id) {
    return yield* new SlackOAuthHandoffInvalidError();
  }

  const { chatImport } = yield* loadImportForAdmin(handoff.importId);

  if (!reconnectsSlackBot(chatImport)) {
    return yield* new ChatImportStateError({ expected: SLACK_RECONNECT_STEP });
  }

  if (chatImport.sourceWorkspaceId !== handoff.team.id) {
    return yield* new ChatImportWorkspaceMismatchError();
  }

  const tokens = slackImportTokens(handoff);

  const reconnected = yield* db.chatImport
    .update({
      where: {
        id: chatImport.id,
        status: "active",
        provider: "slack",
        source: "oauth",
        wizardStep: SLACK_RECONNECT_STEP,
      },
      data: {
        slackBotConnected: handoff.botTokenEnvelope !== null,
        private: { upsert: { create: tokens, update: tokens } },
      },
    })
    .pipe(
      Effect.asSome,
      Effect.catchTag("PrismaRecordNotFoundError", () => Effect.succeedNone),
      Effect.mapError(() => new DbError({ message: "Failed to reconnect the Slack import" })),
    );

  if (Option.isNone(reconnected)) {
    return yield* new ChatImportStateError({ expected: SLACK_RECONNECT_STEP });
  }

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": chatImport.id,
    "slack_import.bot_connected": handoff.botTokenEnvelope !== null,
  });

  return { importId: chatImport.id };
});
