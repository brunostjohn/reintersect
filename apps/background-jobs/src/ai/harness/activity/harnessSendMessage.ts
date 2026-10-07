import type {
  HarnessActivityContext,
  HarnessTaskState,
  HarnessToolCall,
  HarnessToolResult,
} from "./types";
import { redactExactValues } from "@reintersect/effect/utils";
import { Effect, HashMap, Option, Ref, Schema } from "effect";
import { updateTask } from "./harnessActivityFlush";
import { findTask } from "./harnessActivityState";
import { appendMainAgentMessage, dropMainAgentMessage } from "./harnessSubagentParts";
import { sealSubagentTranscript } from "./harnessSubagentTranscript";
import { adoptAgentTask } from "./harnessTaskTracking";

export const SEND_MESSAGE_TOOL_NAME = "SendMessage";

const SentMessage = Schema.Struct({ to: Schema.String, message: Schema.String });

const SentMessageInput = Schema.Union(SentMessage, Schema.parseJson(SentMessage));

const UndeliveredOutput = Schema.Struct({ success: Schema.Literal(false) });

export const noteSentMessage = (
  context: HarnessActivityContext,
  { toolCallId, input }: HarnessToolCall,
) =>
  Effect.gen(function* () {
    const sent = Schema.decodeUnknownOption(SentMessageInput)(input);

    if (Option.isNone(sent)) return;

    const { to, message } = sent.value;
    const recipient = yield* adoptAgentTask(context, {
      toolCallId,
      agentId: to,
      codex: Option.none(),
    });

    if (Option.isNone(recipient)) return;

    const text = redactExactValues(message, context.options.secrets);

    yield* updateTask(context, {
      toolCallId: recipient.value,
      update: (task) => ({ ...task, transcript: appendMainAgentMessage(task.transcript, text) }),
    });
  });

const undelivered = (result: HarnessToolResult) =>
  result.toolName === SEND_MESSAGE_TOOL_NAME &&
  result.preliminary !== true &&
  (result.type === "tool-error" || Schema.is(UndeliveredOutput)(result.output));

export const noteSentMessageResult = (context: HarnessActivityContext, result: HarnessToolResult) =>
  Effect.gen(function* () {
    if (!undelivered(result)) return;

    const sent = Schema.decodeUnknownOption(SentMessageInput)(result.input);

    if (Option.isNone(sent)) return;

    const text = redactExactValues(sent.value.message, context.options.secrets);
    const dropped = yield* Ref.modify(context.tasks, (tasks) =>
      Option.match(
        Option.flatMap(findTask(tasks, { toolCallId: result.toolCallId }), (task) =>
          Option.map(dropMainAgentMessage(task.transcript, text), (transcript) => ({
            ...task,
            transcript,
          })),
        ),
        {
          onNone: () => [Option.none<HarnessTaskState>(), tasks] as const,
          onSome: (task) => [Option.some(task), HashMap.set(tasks, task.toolCallId, task)] as const,
        },
      ),
    );
    const ended = Option.flatMap(dropped, ({ toolCallId, end }) =>
      Option.map(end, ({ finishedAt }) => ({ toolCallId, finishedAt })),
    );

    yield* Option.match(ended, {
      onNone: () => Effect.void,
      onSome: (end) => sealSubagentTranscript(context, end),
    });
  });
