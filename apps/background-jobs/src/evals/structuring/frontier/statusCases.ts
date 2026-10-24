import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { ProviderRoute } from "#circleChat/route/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { CardPromptInput } from "#evals/structuring/frontier/prompts";
import type { CardEvalRoutes } from "#evals/structuring/routes";
import type { StatusRow } from "#evals/structuring/status/score";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { timestampAt } from "@reintersect/chat-structuring/script";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import {
  cardFor,
  conversationMessagesAt,
  goldTitleOf,
  nonEmptyMessages,
  peopleOf,
  windowReactionsAt,
} from "#evals/structuring/cardTasks/conversation";
import { MESSAGE_WINDOW } from "#evals/structuring/frontier/call";
import { settledPrompt, statusPrompt } from "#evals/structuring/frontier/prompts";
import { plansSettled } from "#evals/structuring/status/resolved";
import { cardWindowAt } from "#evals/structuring/status/stateful";

const STATUS_OUTPUT_TOKENS = 200;

const SETTLED_OUTPUT_TOKENS = 400;

export interface StatusCase {
  readonly script: ChatScript;
  readonly expected: Omit<StatusRow, "predicted" | "anchor">;
  readonly input: Option.Option<CardPromptInput>;
  readonly plansSettled: boolean;
}

export const statusCases = () =>
  Array.flatMap(CORPUS, (script) =>
    Array.map(
      script.expectations.status,
      ({ atMs, conversation, phase, waitingOn, why }): StatusCase => {
        const messages = conversationMessagesAt({ script, conversation, atMs });
        const window = cardWindowAt({ script, conversation, atMs });
        const title = Option.getOrElse(goldTitleOf(script, conversation), () => conversation);
        const input = Option.map(nonEmptyMessages(messages), (nonEmpty) => ({
          card: cardFor({ id: conversation, title, messages: nonEmpty }),
          messages: Array.takeRight(nonEmpty, MESSAGE_WINDOW),
          people: peopleOf(script),
          at: timestampAt(script, atMs),
        }));
        const reactions = windowReactionsAt({ script, window, atMs });

        return {
          script,
          expected: {
            scriptId: script.id,
            conversation,
            atMs,
            why,
            expected: { phase, waitingOn },
          },
          input,
          plansSettled: Option.isSome(input) && plansSettled(window, reactions),
        };
      },
    ),
  );

export const statusCall = (input: CardPromptInput, route: ProviderRoute): PlannedCall => ({
  label: "status",
  model: route.model,
  reasoning: route.reasoning,
  prompt: statusPrompt(input, DEFAULT_STATUS_SET),
  outputTokens: STATUS_OUTPUT_TOKENS,
});

export const settledCall = (input: CardPromptInput, route: ProviderRoute): PlannedCall => ({
  label: "settled",
  model: route.model,
  reasoning: route.reasoning,
  prompt: settledPrompt(input),
  outputTokens: SETTLED_OUTPUT_TOKENS,
});

export interface CallsForOptions {
  readonly statusCase: StatusCase;
  readonly routes: Pick<CardEvalRoutes, "status" | "settled">;
}

export const callsFor = ({ statusCase, routes }: CallsForOptions) =>
  Option.match(statusCase.input, {
    onNone: (): ReadonlyArray<PlannedCall> => [],
    onSome: (input) => [
      statusCall(input, routes.status),
      ...(statusCase.plansSettled ? [settledCall(input, routes.settled)] : []),
    ],
  });
