import {
  ReintersectAppCommandOptionValueSchema,
  ReintersectAppInvocationSurfaceSchema,
} from "@reintersect/api/apps/interactive";
import {
  ReintersectAppCommandNameSchema,
  ReintersectAppManifestCommandSchema,
} from "@reintersect/api/apps/manifest";
import { ReintersectAppKeySchema } from "@reintersect/api/apps/primitives";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Match, Option, pipe, Record, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AppCommandRejectedException } from "#effect/errors";

const SUMMARY_SEPARATOR = " · ";

export const DismissAppInvocationArgsSchema = Schema.Struct({ invocationId: Schema.String });

export const RunAppCommandArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  installId: Schema.String,
  command: ReintersectAppCommandNameSchema,
  options: Schema.Record({
    key: ReintersectAppKeySchema,
    value: ReintersectAppCommandOptionValueSchema,
  }),
  surface: ReintersectAppInvocationSurfaceSchema,
});

type RunAppCommandArgs = typeof RunAppCommandArgsSchema.Type;

type AppCommandDeclaration = typeof ReintersectAppManifestCommandSchema.Type;

type AppCommandOption = AppCommandDeclaration["options"][number];

type AppCommandOptionValue = RunAppCommandArgs["options"][string];

const declaredCommands = Schema.decodeUnknownOption(
  Schema.Struct({ commands: Schema.optional(Schema.Array(ReintersectAppManifestCommandSchema)) }),
);

const unavailableCommand = () =>
  new AppCommandRejectedException({
    message: "This command isn't available here",
    reason: "unavailable",
  });

const choiceLabel = (option: AppCommandOption, value: AppCommandOptionValue) =>
  Option.match(
    Array.findFirst(option.choices ?? [], (choice) => choice.value === value),
    { onNone: () => String(value), onSome: ({ label }) => label },
  );

const optionSummary = (option: AppCommandOption, value: AppCommandOptionValue) =>
  Match.value(value).pipe(
    Match.when({ kind: "member" }, ({ name }) => name),
    Match.when({ kind: "circle" }, ({ name }) => name),
    Match.when({ kind: "appObject" }, ({ title }) => title),
    Match.orElse(() => choiceLabel(option, value)),
  );

export const appCommandOptionsSummary = (
  declaration: AppCommandDeclaration,
  values: RunAppCommandArgs["options"],
) =>
  pipe(
    declaration.options,
    Array.filterMap((option) =>
      Option.map(Record.get(values, option.name), (value) => optionSummary(option, value)),
    ),
    Array.match({ onEmpty: () => null, onNonEmpty: Array.join(SUMMARY_SEPARATOR) }),
  );

const placementOf = (surface: RunAppCommandArgs["surface"]) =>
  Match.value(surface).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ circleId, conversationId }) => ({
        teamId: circleId,
        postId: conversationId,
        partnerMemberId: null,
      }),
      dm: ({ partnerMemberId }) => ({ teamId: null, postId: null, partnerMemberId }),
    }),
  );

export const appInvocationClientMutators = {
  runCommand: defineEffectMutator(
    RunAppCommandArgsSchema,
    Effect.fn("appInvocation.runCommand.client")(function* ({
      args: { id, installId, command, options, surface },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const install = yield* tx
        .run(
          builder.appInstall
            .where("id", "=", installId)
            .where("organizationId", "=", ctx.orgId)
            .related("version")
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () => Effect.fail(unavailableCommand())),
        );
      const declaration = yield* pipe(
        declaredCommands(install.version?.manifest),
        Option.flatMap(({ commands = [] }) =>
          Array.findFirst(commands, ({ name }) => name === command),
        ),
        Effect.orElseFail(unavailableCommand),
      );
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.appInvocation.insert({
        id,
        kind: "Command",
        name: command,
        appId: install.appId,
        installId,
        organizationId: ctx.orgId,
        invokerMemberId: ctx.memberId,
        ...placementOf(surface),
        options,
        optionsSummary: appCommandOptionsSummary(declaration, options),
        status: "Running",
        createdAt: now,
      });
    }),
  ),
  dismiss: defineEffectMutator(
    DismissAppInvocationArgsSchema,
    Effect.fn("appInvocation.dismiss.client")(function* ({ args: { invocationId }, ctx }) {
      const tx = yield* TransactionService;

      const invocation = yield* tx
        .run(
          builder.appInvocation
            .where("id", "=", invocationId)
            .where("organizationId", "=", ctx.orgId)
            .where("invokerMemberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.appInvocation.update({ id: invocation.id, dismissedAt: now });
    }),
  ),
};
