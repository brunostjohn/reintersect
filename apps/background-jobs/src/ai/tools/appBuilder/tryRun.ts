import type { AppInvocationRejectedError } from "@reintersect/effect/services";
import type { TryAppPreviewRunRequest } from "./trySchemas";
import type {
  AppBuilderUser,
  PreparedTry,
  TryDelivery,
  TryInvocationColumns,
  TryRefusal,
  TryTarget,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  AppInteractiveDeliveries,
  declaredAppCommand,
  declaredAppMessageAction,
  resolveCommandOptions,
} from "@reintersect/effect/services";
import { appCommandOptionsSummary } from "@reintersect/zero/mutations";
import { Clock, Effect, Either, Match, Option } from "effect";

const CONTEXT_COLUMNS = {
  message: "Message",
  thread: "Thread",
  conversation: "Conversation",
} as const satisfies Record<string, TryInvocationColumns["context"]>;

type TryPreparation = Either.Either<PreparedTry, TryRefusal>;

export interface PrepareTryOptions {
  readonly user: AppBuilderUser;
  readonly target: TryTarget;
  readonly run: TryAppPreviewRunRequest;
}

const refusal = (reason: TryRefusal["reason"], message?: string): TryRefusal => ({
  reason,
  message: Option.fromNullable(message),
  findings: [],
});

const refused = (reason: TryRefusal["reason"]): TryPreparation => Either.left(refusal(reason));

const prepared = (value: PreparedTry): TryPreparation => Either.right(value);

const rejectedInput = ({ reason, option }: AppInvocationRejectedError) =>
  refusal(
    "invalid-input",
    reason === "missing"
      ? `The ${option ?? "required"} option is missing.`
      : `The ${option ?? "submitted"} option's value isn't valid for this command.`,
  );

const tryAuthor = Effect.fn("ai.appBuilder.tryAuthor")(function* (
  user: AppBuilderUser,
  authorName: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: user.memberId },
    select: { user: { select: { name: true } } },
  });

  return {
    id: user.memberId,
    kind: "member" as const,
    memberId: user.memberId,
    displayName: Option.getOrElse(authorName, () => member.user.name),
  };
});

const prepareCommand = Effect.fn("ai.appBuilder.prepareCommand")(function* (
  { user, target }: Omit<PrepareTryOptions, "run">,
  run: Extract<TryAppPreviewRunRequest, { readonly kind: "command" }>,
) {
  const deliveries = yield* AppInteractiveDeliveries;

  const declaration = declaredAppCommand(target.manifest, run.command);

  if (Option.isNone(declaration)) return refused("unknown-command");

  return yield* resolveCommandOptions({
    command: declaration.value,
    submitted: run.options ?? {},
    organizationId: user.orgId,
    invokerMemberId: user.memberId,
  }).pipe(
    Effect.map((values) =>
      prepared({
        columns: {
          kind: "Command",
          name: run.command,
          options: values,
          optionsSummary: appCommandOptionsSummary(declaration.value, values),
        },
        deliver: ({ invocationId, interactionToken }: TryDelivery) =>
          deliveries.commandRun({
            installId: target.installId,
            actorMemberId: user.memberId,
            data: {
              command: run.command,
              options: values,
              surface: { kind: "dm", partnerMemberId: user.memberId },
              invocationId,
              interactionToken,
            },
          }),
      }),
    ),
    Effect.catchTag("AppInvocationRejectedError", (rejected) =>
      Effect.succeed<TryPreparation>(Either.left(rejectedInput(rejected))),
    ),
  );
});

const prepareMessageAction = Effect.fn("ai.appBuilder.prepareMessageAction")(function* (
  { user, target }: Omit<PrepareTryOptions, "run">,
  run: Extract<TryAppPreviewRunRequest, { readonly kind: "messageAction" }>,
) {
  const deliveries = yield* AppInteractiveDeliveries;

  const declaration = declaredAppMessageAction(target.manifest, run.action);

  if (Option.isNone(declaration)) return refused("unknown-action");

  const author = yield* tryAuthor(user, Option.fromNullable(run.message.authorName));
  const createdAt = new Date(yield* Clock.currentTimeMillis);
  const messageId = yield* Effect.sync(createId);
  const level = declaration.value.context;

  return prepared({
    columns: { kind: "MessageAction", name: run.action, context: CONTEXT_COLUMNS[level] },
    deliver: ({ invocationId, interactionToken }: TryDelivery) =>
      deliveries.messageActionRun({
        installId: target.installId,
        actorMemberId: user.memberId,
        data: {
          id: run.action,
          message: { id: messageId, conversationId: null, text: run.message.text, author },
          context: {
            level,
            message: { id: messageId, text: run.message.text, author, createdAt },
          },
          surface: { kind: "dm", partnerMemberId: user.memberId },
          invocationId,
          interactionToken,
        },
      }),
  });
});

export const prepareTry = ({ run, ...options }: PrepareTryOptions) =>
  Match.value(run).pipe(
    Match.discriminatorsExhaustive("kind")({
      command: (command) => prepareCommand(options, command),
      messageAction: (action) => prepareMessageAction(options, action),
    }),
  );
