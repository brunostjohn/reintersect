import type { ConversationCard } from "@reintersect/chat-structuring/contract";
import type { CardTaskRun, CardTaskSpec } from "#circleChat/cards/task";
import type { CardContext, CardTaskKind } from "#circleChat/cards/types";
import type { PromptParts } from "#circleChat/prompts/cache";
import type { CardPromptInput } from "#circleChat/prompts/cards";
import { titleOverlap } from "@reintersect/chat-structuring/contract";
import { heardThroughMs, settledAsk } from "@reintersect/chat-structuring/status";
import { Array, Effect, Option } from "effect";
import { externalWaitHandles, relayProblems } from "#circleChat/cards/externalRelay";
import {
  LINE_RESTATES_TITLE,
  lineProblems,
  settledProblems,
  statusProblems,
  titleProblems,
} from "#circleChat/cards/gates";
import { runCardTask } from "#circleChat/cards/task";
import { writtenMessage } from "#circleChat/load/cards";
import { structuringCacheKey } from "#circleChat/prompts/cache";
import {
  LineAnswerSchema,
  linePromptParts,
  requestClosePromptParts,
  SettledAnswerSchema,
  STRUCTURING_LINE_PROMPT_VERSION,
  STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION,
  STRUCTURING_SETTLED_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
  STRUCTURING_TITLE_PROMPT_VERSION,
  StatusAnswerSchema,
  settledPromptParts,
  statusPromptParts,
  TitleAnswerSchema,
  titlePromptParts,
} from "#circleChat/prompts/cards";
import { loadTaskRoute } from "#circleChat/route/config";
import { withStructuringTrace } from "#circleChat/route/observability";
import { servedRoute } from "#circleChat/route/ultrafast";

export const CARD_PROMPT_NAMES: Readonly<Record<CardTaskKind, string>> = {
  title: "circle_chat_title",
  line: "circle_chat_line",
  status: "circle_chat_status",
  settled: "circle_chat_settled",
};

export interface LoggedCardRun<A> {
  readonly task: CardTaskKind;
  readonly promptVersion: string;
  readonly input: unknown;
  readonly run: CardTaskRun<A>;
}

export const validOutput = <A>(logged: LoggedCardRun<A>) =>
  Option.flatMap(logged.run.primary, ({ output }) => output);

export interface CardTaskEnvironment {
  readonly context: CardContext;
  readonly requestKey: string;
  readonly nowMs: number;
  readonly ultrafast: boolean;
}

interface RunLoggedOptions<A, I extends Record<string, unknown>> {
  readonly environment: CardTaskEnvironment;
  readonly spec: CardTaskSpec<A, I>;
  readonly input: unknown;
}

const runLogged = <A, I extends Record<string, unknown>>({
  environment: { context, requestKey, ultrafast },
  spec,
  input,
}: RunLoggedOptions<A, I>) =>
  Effect.gen(function* () {
    const route = servedRoute(yield* loadTaskRoute(spec.task), ultrafast);

    const callContext = {
      organizationId: context.circle.organizationId,
      teamId: context.circle.teamId,
      task: spec.task,
      pass: "card",
    };
    const run = yield* runCardTask({ spec, route, context: callContext }).pipe(
      withStructuringTrace({
        context: { ...callContext, role: "primary" },
        requestKey,
        privacy: context.privacy,
      }),
    );

    return {
      task: spec.task,
      promptVersion: spec.promptVersion,
      input,
      run,
    } satisfies LoggedCardRun<A>;
  });

interface CardPromptOptions {
  readonly environment: CardTaskEnvironment;
  readonly task: CardTaskKind;
  readonly parts: PromptParts;
}

const cardPrompt = ({ environment, task, parts }: CardPromptOptions) => ({
  ...parts,
  cacheKey: structuringCacheKey({ task, scopeId: environment.context.card.id }),
});

const promptInput = (
  environment: CardTaskEnvironment,
  card: ConversationCard,
): CardPromptInput => ({
  card,
  messages: environment.context.messages,
  people: environment.context.people,
  at: new Date(environment.nowMs).toISOString(),
  ...Option.match(environment.context.circleStatuses, {
    onNone: () => ({}),
    onSome: (statuses) => ({ statuses }),
  }),
});

export const runStatusTask = (
  environment: CardTaskEnvironment,
  closingReplies: Option.Option<ReadonlyArray<string>> = Option.none(),
) => {
  const { card, messages, events, statusSet, people, state, timedReactions, externalWaits } =
    environment.context;
  const waits = externalWaitHandles(externalWaits);
  const input = { ...promptInput(environment, card), externalWaits: waits };
  const closesRequest = Option.isSome(closingReplies);
  const statusValid = statusProblems({
    statusSet,
    messages: Array.map(messages, writtenMessage),
    closesRequest,
  });
  const relayValid = relayProblems({ waits, messages });

  return runLogged({
    environment,
    input: {
      card,
      messages,
      events,
      statusSet,
      people,
      state,
      timedReactions,
      externalWaits: Array.map(waits, ({ handle, wait }) => ({ handle, ...wait })),
      ...Option.match(closingReplies, {
        onNone: () => ({}),
        onSome: (closingReplyIds) => ({ closingReplyIds }),
      }),
    },
    spec: {
      task: "status",
      schema: StatusAnswerSchema,
      prompt: cardPrompt({
        environment,
        task: "status",
        parts: closesRequest
          ? requestClosePromptParts(input, statusSet)
          : statusPromptParts(input, statusSet),
      }),
      promptName: CARD_PROMPT_NAMES.status,
      promptVersion: closesRequest
        ? STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION
        : STRUCTURING_STATUS_PROMPT_VERSION,
      validate: (output) => [...statusValid(output), ...relayValid(output)],
    },
  });
};

export const settledAskOptions = ({ context, nowMs }: CardTaskEnvironment) => ({
  acted: context.asks.acted,
  state: context.state,
  cleared: context.agreementCleared,
  reactions: context.timedReactions,
  lastAsk: context.lastSettledAsk,
  nowMs,
});

export const runSettledTask = (environment: CardTaskEnvironment) => {
  const { context, nowMs } = environment;
  const { card, messages, people, timedReactions, state } = context;

  return Effect.transposeMapOption(settledAsk(settledAskOptions(environment)), (ask) =>
    runLogged({
      environment,
      input: {
        card,
        messages,
        people,
        state,
        timedReactions,
        agreementCleared: Option.getOrNull(context.agreementCleared),
        ask: {
          trigger: ask.trigger,
          atMs: nowMs,
          heardThroughMs: heardThroughMs(messages, timedReactions),
        },
      },
      spec: {
        task: "settled",
        schema: SettledAnswerSchema,
        prompt: cardPrompt({
          environment,
          task: "settled",
          parts: settledPromptParts(promptInput(environment, card)),
        }),
        promptName: CARD_PROMPT_NAMES.settled,
        promptVersion: STRUCTURING_SETTLED_PROMPT_VERSION,
        validate: settledProblems(messages),
      },
    }).pipe(Effect.map((logged) => ({ ask, logged }))),
  );
};

export const runLineTask = (environment: CardTaskEnvironment, card: ConversationCard) => {
  const { messages, events, people } = environment.context;

  return runLogged({
    environment,
    input: { card, messages, events, people },
    spec: {
      task: "line",
      schema: LineAnswerSchema,
      prompt: cardPrompt({
        environment,
        task: "line",
        parts: linePromptParts({ ...promptInput(environment, card), events }),
      }),
      promptName: CARD_PROMPT_NAMES.line,
      promptVersion: STRUCTURING_LINE_PROMPT_VERSION,
      validate: lineProblems(card.title),
      lenient: {
        problems: [LINE_RESTATES_TITLE],
        rank: ({ line }) => titleOverlap(line, card.title),
      },
    },
  });
};

export const lineWrite = (logged: LoggedCardRun<typeof LineAnswerSchema.Type>) =>
  Option.flatMap(logged.run.primary, ({ output, problems }) =>
    Option.map(output, ({ line, show }) => ({
      text: line.trim(),
      show: show && !Array.isNonEmptyReadonlyArray(problems),
    })),
  );

export const runTitleTask = (environment: CardTaskEnvironment, card: ConversationCard) => {
  const { messages, people } = environment.context;

  return runLogged({
    environment,
    input: { card, messages, people },
    spec: {
      task: "title",
      schema: TitleAnswerSchema,
      prompt: cardPrompt({
        environment,
        task: "title",
        parts: titlePromptParts(promptInput(environment, card)),
      }),
      promptName: CARD_PROMPT_NAMES.title,
      promptVersion: STRUCTURING_TITLE_PROMPT_VERSION,
      validate: titleProblems,
    },
  });
};
