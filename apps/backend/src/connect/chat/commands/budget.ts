import type { ChatChannelRef } from "./types";
import { Duration, Effect, Match } from "effect";
import { consumeConnectBudget } from "#connect/rateLimit";

const CHAT_WORKSPACE_RATE_LIMIT = 30;

const CHAT_WORKSPACE_RATE_WINDOW = Duration.minutes(1);

type ChatWorkspace = Pick<ChatChannelRef, "provider" | "workspaceId">;

const budgetKey = ({ provider, workspaceId }: ChatWorkspace) =>
  Match.value(provider).pipe(
    Match.when("slack", () => `connect::slack-team::${workspaceId}`),
    Match.when("discord", () => `connect::discord-guild::${workspaceId}`),
    Match.exhaustive,
  );

export const consumeChatWorkspaceBudget = (workspace: ChatWorkspace) =>
  consumeConnectBudget({
    key: budgetKey(workspace),
    limit: CHAT_WORKSPACE_RATE_LIMIT,
    window: CHAT_WORKSPACE_RATE_WINDOW,
  }).pipe(
    Effect.as(true),
    Effect.catchTag("RateLimitError", () => Effect.succeed(false)),
  );
