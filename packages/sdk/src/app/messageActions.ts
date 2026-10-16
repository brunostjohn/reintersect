import type {
  ReintersectAppCommandRunDataSchema,
  ReintersectAppMessageActionRunDataSchema,
} from "@reintersect/api/apps";
import type { DeliveryContext } from "./context";
import { Array, Effect, Match, Option } from "effect";
import { defer } from "./answers";
import { pieceServices } from "./context";
import { invokeHandler } from "./handlers";
import { unknownPiece } from "./invocationAnswers";
import { answerInvocation } from "./invocations";

type MessageActionRunData = typeof ReintersectAppMessageActionRunDataSchema.Type;

type CommandRunData = typeof ReintersectAppCommandRunDataSchema.Type;

const actionContext = ({ context }: MessageActionRunData) =>
  Match.value(context.level).pipe(
    Match.when("message", (level) => ({ level, message: context.message })),
    Match.when("thread", (level) => ({
      level,
      message: context.message,
      thread: context.thread ?? [],
    })),
    Match.when("conversation", (level) => ({
      level,
      message: context.message,
      conversation: context.conversation,
      surrounding: context.surrounding,
    })),
    Match.exhaustive,
  );

export const messageActionRun = Effect.fn("ReintersectApp.messageActionRun")(function* (
  delivery: DeliveryContext,
  data: MessageActionRunData,
) {
  const spec = yield* Option.match(
    Array.findFirst(delivery.app.messageActions, ({ id }) => id === data.id),
    {
      onNone: () =>
        Effect.fail(unknownPiece("messageAction", data.id, "Add it with .addMessageAction().")),
      onSome: Effect.succeed,
    },
  );
  const services = yield* pieceServices(delivery, spec);
  const invocation = { id: data.invocationId, interactionToken: data.interactionToken };

  const handler = `Message action "${spec.id}"`;
  const result = yield* invokeHandler(handler, () =>
    spec.handle({
      ...services,
      message: data.message,
      context: actionContext(data),
      surface: data.surface,
      invocation,
      defer,
    }),
  );

  return yield* answerInvocation({
    delivery,
    services,
    invocation,
    handler,
    progress: spec.progress,
    result,
  });
});

export const commandRun = Effect.fn("ReintersectApp.commandRun")(function* (
  delivery: DeliveryContext,
  data: CommandRunData,
) {
  const spec = yield* Option.match(
    Array.findFirst(delivery.app.commands ?? [], ({ name }) => name === data.command),
    {
      onNone: () =>
        Effect.fail(unknownPiece("command", data.command, "Add it with .addCommand().")),
      onSome: Effect.succeed,
    },
  );
  const services = yield* pieceServices(delivery, spec);
  const invocation = { id: data.invocationId, interactionToken: data.interactionToken };

  const handler = `Command "${spec.name}"`;
  const options = yield* spec.parseOptions(data.options);
  const result = yield* invokeHandler(handler, () =>
    spec.handle({
      ...services,
      command: data.command,
      options,
      surface: data.surface,
      invocation,
      defer,
    }),
  );

  return yield* answerInvocation({
    delivery,
    services,
    invocation,
    handler,
    progress: spec.progress,
    result,
  });
});
