import type { ChatMessage, SettledOutput } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { AgreedCandidate, AgreementSignal } from "@reintersect/chat-structuring/status";
import type { ProviderRoute } from "#circleChat/route/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { JevTarget } from "#evals/structuring/frontier/jev";
import type { CardPromptInput } from "#evals/structuring/frontier/prompts";
import type { CardEvalRoutes } from "#evals/structuring/routes";
import type { StatusRow } from "#evals/structuring/status/score";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { timestampAt } from "@reintersect/chat-structuring/script";
import {
  actOver,
  agreedCandidates,
  agreementSignals,
  citedAgreement,
  DEFAULT_STATUS_SET,
} from "@reintersect/chat-structuring/status";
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
import { ANSWER_ANCHOR_LABEL, plannedJevCall } from "#evals/structuring/frontier/jev";
import { settledPrompt, statusPrompt } from "#evals/structuring/frontier/prompts";
import { plansSettled } from "#evals/structuring/status/resolved";
import { cardWindowAt } from "#evals/structuring/status/stateful";

const STATUS_OUTPUT_TOKENS = 200;

const SETTLED_OUTPUT_TOKENS = 200;

export interface StatusCase {
  readonly script: ChatScript;
  readonly expected: Omit<StatusRow, "predicted" | "anchor">;
  readonly input: Option.Option<CardPromptInput>;
  readonly plansSettled: boolean;
  readonly window: ReadonlyArray<ChatMessage>;
  readonly jevTargets: ReadonlyArray<AgreedCandidate>;
  readonly anchorEstimate: Option.Option<AgreedCandidate>;
}

const signalCandidate = (window: ReadonlyArray<ChatMessage>, signal: AgreementSignal) =>
  Option.map(
    Array.findFirst(window, ({ id }) => id === signal.targetId),
    ({ authorId }): AgreedCandidate => ({
      proposalId: signal.targetId,
      proposerId: authorId,
      implied: true,
      supporters: [signal.actorId],
      evidenceMessageIds: [signal.targetId],
      reactionSupporters: [],
      disputed: false,
    }),
  );

const undisputedCandidates = (window: ReadonlyArray<ChatMessage>) =>
  Array.filter(agreedCandidates(actOver(window)), ({ disputed }) => !disputed);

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
        const planned = Option.isSome(input) && plansSettled(window, reactions);
        const acted = actOver(window);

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
          plansSettled: planned,
          window,
          jevTargets: planned ? undisputedCandidates(window) : [],
          anchorEstimate: Option.flatMap(
            Option.filter(Array.last(agreementSignals({ acted, reactions })), () => planned),
            (signal) => signalCandidate(window, signal),
          ),
        };
      },
    ),
  );

export const jevTargetOf = (
  { script, window }: StatusCase,
  candidate: AgreedCandidate,
): JevTarget => ({
  candidate,
  messages: window,
  people: peopleOf(script),
});

export const answerAnchorOf = (statusCase: StatusCase, output: SettledOutput) =>
  Option.filter(
    Option.flatMap(
      Option.liftPredicate(
        output,
        ({ agreed }) => agreed && Option.isSome(statusCase.anchorEstimate),
      ),
      ({ evidenceMessageIds }) => citedAgreement(actOver(statusCase.window), evidenceMessageIds),
    ),
    ({ proposalId }) =>
      !Array.some(statusCase.jevTargets, (target) => target.proposalId === proposalId),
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
  readonly jevModel: string;
  readonly routes: Pick<CardEvalRoutes, "status" | "settled">;
}

export const callsFor = ({ statusCase, jevModel, routes }: CallsForOptions) =>
  Option.match(statusCase.input, {
    onNone: (): ReadonlyArray<PlannedCall> => [],
    onSome: (input) => [
      statusCall(input, routes.status),
      ...(statusCase.plansSettled ? [settledCall(input, routes.settled)] : []),
      ...Array.map(statusCase.jevTargets, (candidate) =>
        plannedJevCall(jevModel, jevTargetOf(statusCase, candidate)),
      ),
      ...Option.toArray(
        Option.map(statusCase.anchorEstimate, (candidate) => ({
          ...plannedJevCall(jevModel, jevTargetOf(statusCase, candidate)),
          label: ANSWER_ANCHOR_LABEL,
        })),
      ),
    ],
  });
