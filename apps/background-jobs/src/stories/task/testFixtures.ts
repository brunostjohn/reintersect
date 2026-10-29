import type {
  StoryTaskCallOutcome,
  StoryTaskLogRow,
  StoryTaskLogSettlement,
} from "#stories/task/types";
import { OpenRouterModelsTest } from "@reintersect/effect/ai";
import { Array, Effect, Layer, Ref, Schema } from "effect";
import { StoryTaskLogWriter } from "#stories/task/log";

interface LoggedTaskRow {
  readonly id: string;
  readonly row: StoryTaskLogRow;
}

const SETTLEABLE_OUTCOMES: ReadonlyArray<StoryTaskCallOutcome> = ["accepted", "problems"];

const settleLogged = (logged: LoggedTaskRow, { id, outcome, problems }: StoryTaskLogSettlement) =>
  logged.id === id && Array.contains(SETTLEABLE_OUTCOMES, logged.row.outcome)
    ? { id, row: { ...logged.row, outcome, problems: [...logged.row.problems, ...problems] } }
    : logged;

export const makeStoryTaskLogMemory = Effect.gen(function* () {
  const logged = yield* Ref.make<ReadonlyArray<LoggedTaskRow>>([]);

  return {
    rows: Effect.map(Ref.get(logged), (current) => Array.map(current, ({ row }) => row)),
    layer: Layer.succeed(
      StoryTaskLogWriter,
      StoryTaskLogWriter.make({
        insert: (row) =>
          Ref.modify(logged, (current) => {
            const id = `task-log-${current.length + 1}`;

            return [id, [...current, { id, row }]] as const;
          }),
        settle: (settlement) =>
          Ref.update(logged, (current) =>
            Array.map(current, (entry) => settleLogged(entry, settlement)),
          ),
      }),
    ),
  };
});

const OpenRouterRequestSchema = Schema.Struct({
  model: Schema.String,
  messages: Schema.Array(
    Schema.Struct({ role: Schema.String, content: Schema.optional(Schema.Unknown) }),
  ),
  reasoning: Schema.optional(Schema.Struct({ effort: Schema.String })),
});

export type OpenRouterRequest = typeof OpenRouterRequestSchema.Type;

interface OpenRouterReplyOptions {
  readonly content: string;
  readonly costUsd: number;
}

const openRouterReply = ({ content, costUsd }: OpenRouterReplyOptions) =>
  Response.json({
    id: "gen-story",
    model: "openai/gpt-6.1-sol",
    provider: "OpenAI",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 30, completion_tokens: 12, total_tokens: 42, cost: costUsd },
  });

export const openRouterAnswer = (value: unknown, costUsd: number) =>
  openRouterReply({ content: JSON.stringify(value), costUsd });

export const openRouterText = (content: string, costUsd: number) =>
  openRouterReply({ content, costUsd });

export const openRouterError = (status: number) =>
  Response.json({ error: { message: "Provider returned error", code: status } }, { status });

export const scriptedOpenRouter = (
  reply: (request: OpenRouterRequest, index: number) => Response,
) => {
  const requests: Array<OpenRouterRequest> = [];

  const fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = Schema.decodeUnknownSync(OpenRouterRequestSchema)(
        await new Request(input, init).json(),
      );

      requests.push(request);

      return reply(request, requests.length - 1);
    },
    { preconnect: () => undefined },
  );

  return { requests, layer: OpenRouterModelsTest(fetch) };
};
