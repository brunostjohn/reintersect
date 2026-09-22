import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, CurrentUser } from "@reintersect/effect/services";
import { SECRET_KEY_NAME } from "@reintersect/effect/utils";
import { Array, Effect, Option, Record, Redacted, Schema } from "effect";
import { conversationPrivacySelect, isPrivateConversation } from "#services/conversationPrivacy";

const SUPPLIED_SECRET_MIN_LENGTH = 8;

export class CodingEnvironmentVariableUnavailableError extends Schema.TaggedError<CodingEnvironmentVariableUnavailableError>()(
  "CodingEnvironmentVariableUnavailableError",
  { message: Schema.String },
) {}

const unavailable = () =>
  new CodingEnvironmentVariableUnavailableError({
    message: "The workspace's environment variables couldn't be read.",
  });

export interface EffectiveEnvironment {
  readonly names: ReadonlyArray<string>;
  readonly personalIncluded: boolean;
  readonly sensitiveEnvironment: Readonly<Record<string, string>>;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly values: Readonly<Record<string, string>>;
}

export const withSystemEnvironment = (
  environment: EffectiveEnvironment,
  system: Readonly<Record<string, string>>,
): EffectiveEnvironment =>
  Object.keys(system).some((key) => key in environment.values)
    ? environment
    : {
        names: environment.names,
        personalIncluded: environment.personalIncluded,
        sensitiveEnvironment: { ...system, ...environment.sensitiveEnvironment },
        sensitiveValues: [...new Set([...environment.sensitiveValues, ...Object.values(system)])],
        values: { ...system, ...environment.values },
      };

export class CodingEnvironmentVariables extends Effect.Service<CodingEnvironmentVariables>()(
  "@reintersect/background-jobs/CodingEnvironmentVariables",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const encryption = yield* AgentEnvironmentEncryption;

      const personalAvailable = Effect.fn("codingEnvironmentVariables.personalAvailable")(
        function* (conversationId: string) {
          const currentUser = yield* CurrentUser;
          const conversation = yield* db.memberAgentConversation.findUnique({
            where: { id: conversationId },
            select: conversationPrivacySelect,
          });

          return isPrivateConversation(conversation, currentUser.memberId);
        },
      );

      const listNames = Effect.fn("codingEnvironmentVariables.listNames")(function* (
        includePersonal = true,
      ) {
        const currentUser = yield* CurrentUser;

        const variables = yield* db.agentEnvironmentVariable.findMany({
          where: includePersonal
            ? { OR: [{ organizationId: currentUser.orgId }, { memberId: currentUser.memberId }] }
            : { organizationId: currentUser.orgId },
          select: { key: true },
          orderBy: { key: "asc" },
        });

        return [...new Set(Array.map(variables, ({ key }) => key))];
      });

      const effective = Effect.fn("codingEnvironmentVariables.effective")(function* (
        supplied: Readonly<Record<string, string>> = {},
        includePersonal = true,
      ) {
        const currentUser = yield* CurrentUser;

        const variables = yield* db.agentEnvironmentVariable.findMany({
          where: includePersonal
            ? { OR: [{ organizationId: currentUser.orgId }, { memberId: currentUser.memberId }] }
            : { organizationId: currentUser.orgId },
          include: { secret: true },
          orderBy: { createdAt: "asc" },
        });
        const decrypted = yield* Effect.forEach(variables, (variable) =>
          Effect.gen(function* () {
            const secret = yield* Option.fromNullable(variable.secret).pipe(
              Effect.mapError(unavailable),
            );
            const scope =
              variable.memberId === null
                ? yield* Option.fromNullable(variable.organizationId).pipe(
                    Effect.map((id) => ({ type: "organization" as const, id })),
                    Effect.mapError(unavailable),
                  )
                : { type: "member" as const, id: variable.memberId };
            const value = yield* encryption.decrypt({
              variableId: variable.id,
              scope,
              key: variable.key,
              envelope: secret.encryptedValue,
            });

            return { key: variable.key, personal: variable.memberId !== null, value };
          }).pipe(Effect.mapError(unavailable)),
        );
        const workspace = Object.fromEntries(
          Array.map(
            Array.filter(decrypted, ({ personal }) => !personal),
            ({ key, value }) => [key, Redacted.value(value)],
          ),
        );
        const personalEnvironment = Object.fromEntries(
          Array.map(
            Array.filter(decrypted, ({ personal }) => personal),
            ({ key, value }) => [key, Redacted.value(value)],
          ),
        );
        const configured = { ...workspace, ...personalEnvironment };
        const values = { ...configured, ...supplied };
        const sensitiveEnvironment = Record.filter(
          values,
          (value, key) =>
            !Record.has(supplied, key) ||
            (SECRET_KEY_NAME.test(key) && value.length >= SUPPLIED_SECRET_MIN_LENGTH),
        );

        return {
          names: Object.keys(configured).sort(),
          personalIncluded: Object.keys(personalEnvironment).length > 0,
          sensitiveEnvironment,
          sensitiveValues: Array.dedupe(Object.values(sensitiveEnvironment)),
          values,
        };
      });

      const encryptCommandEnvironment = Effect.fn(
        "codingEnvironmentVariables.encryptCommandEnvironment",
      )(function* (commandId: string, values: Readonly<Record<string, string>>) {
        return yield* encryption
          .encryptCommandEnvironment({ commandId, values })
          .pipe(Effect.mapError(unavailable));
      });

      const commandSensitiveValues = Effect.fn("codingEnvironmentVariables.commandSensitiveValues")(
        function* (commandId: string) {
          const snapshot = yield* db.memberAgentConversationCodingCommandEnvironment
            .findUnique({ where: { commandId } })
            .pipe(Effect.map(Option.fromNullable));

          return yield* Option.match(snapshot, {
            onNone: () => Effect.succeed<ReadonlyArray<string>>([]),
            onSome: ({ encryptedEnvironment }) =>
              encryption
                .decryptCommandEnvironment({ commandId, envelope: encryptedEnvironment })
                .pipe(
                  Effect.map((environment) => Object.values(Redacted.value(environment))),
                  Effect.mapError(unavailable),
                ),
          });
        },
      );

      return {
        commandSensitiveValues,
        effective,
        encryptCommandEnvironment,
        listNames,
        personalAvailable,
      };
    }),
  },
) {}
