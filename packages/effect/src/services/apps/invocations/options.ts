import type {
  AppCommandOptionDeclaration,
  AppCommandOptionValue,
  ResolveCommandOptionsOptions,
} from "./types";
import { type PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, pipe, Record, Schema } from "effect";
import { AppInvocationRejectedError } from "./errors";

const STRING_OPTION_MAX_LENGTH = 1000;

const SUMMARY_SEPARATOR = " · ";

const StringOptionSchema = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.maxLength(STRING_OPTION_MAX_LENGTH),
);

const MemberOptionSchema = Schema.Struct({
  kind: Schema.Literal("member"),
  memberId: Schema.String,
});

const CircleOptionSchema = Schema.Struct({
  kind: Schema.Literal("circle"),
  circleId: Schema.String,
});

const AppObjectOptionSchema = Schema.Struct({
  kind: Schema.Literal("appObject"),
  id: Schema.String,
  title: Schema.String,
});

interface ResolvedOption {
  readonly name: string;
  readonly value: AppCommandOptionValue;
  readonly summary: string;
}

interface ResolveOptionOptions extends Omit<ResolveCommandOptionsOptions, "command" | "submitted"> {
  readonly declaration: AppCommandOptionDeclaration;
  readonly value: AppCommandOptionValue;
}

const invalid = (option: string) => new AppInvocationRejectedError({ reason: "invalid", option });

const decodeOption = <A, I>(schema: Schema.Schema<A, I>, value: unknown, option: string) =>
  Effect.mapError(Schema.decodeUnknown(schema)(value), () => invalid(option));

const resolveMember = Effect.fn("appInvocations.resolveMemberOption")(function* ({
  declaration,
  value,
  organizationId,
}: ResolveOptionOptions) {
  const db = yield* PrismaService;

  const { memberId } = yield* decodeOption(MemberOptionSchema, value, declaration.name);
  const member = yield* db.member.findFirst({
    where: { id: memberId, organizationId, deactivated: false },
    select: { id: true, user: { select: { name: true } } },
  });

  if (member === null) return yield* invalid(declaration.name);

  return { kind: "member" as const, memberId: member.id, name: member.user.name };
});

const resolveCircle = Effect.fn("appInvocations.resolveCircleOption")(function* ({
  declaration,
  value,
  organizationId,
  invokerMemberId,
}: ResolveOptionOptions) {
  const db = yield* PrismaService;

  const { circleId } = yield* decodeOption(CircleOptionSchema, value, declaration.name);
  const circle = yield* db.team.findFirst({
    where: {
      id: circleId,
      orgId: organizationId,
      OR: [
        { visibility: "public" },
        { teamMembers: { some: { memberId: invokerMemberId, disabled: false } } },
      ],
    },
    select: { id: true, name: true },
  });

  if (circle === null) return yield* invalid(declaration.name);

  return { kind: "circle" as const, circleId: circle.id, name: circle.name };
});

const resolveChoice = ({ declaration, value }: ResolveOptionOptions) =>
  Effect.filterOrFail(
    decodeOption(Schema.String, value, declaration.name),
    (picked) => Array.some(declaration.choices ?? [], (choice) => choice.value === picked),
    () => invalid(declaration.name),
  );

const resolveOption = (options: ResolveOptionOptions) =>
  Match.value(options.declaration.type).pipe(
    Match.withReturnType<
      Effect.Effect<
        AppCommandOptionValue,
        AppInvocationRejectedError | PrismaConnectionError,
        PrismaService
      >
    >(),
    Match.when("string", () =>
      decodeOption(StringOptionSchema, options.value, options.declaration.name),
    ),
    Match.when("integer", () => decodeOption(Schema.Int, options.value, options.declaration.name)),
    Match.when("number", () =>
      decodeOption(Schema.Number.pipe(Schema.finite()), options.value, options.declaration.name),
    ),
    Match.when("boolean", () =>
      decodeOption(Schema.Boolean, options.value, options.declaration.name),
    ),
    Match.when("choice", () => resolveChoice(options)),
    Match.when("member", () => resolveMember(options)),
    Match.when("circle", () => resolveCircle(options)),
    Match.when("appObject", () =>
      decodeOption(AppObjectOptionSchema, options.value, options.declaration.name),
    ),
    Match.exhaustive,
  );

interface SummaryTextOptions {
  readonly declaration: AppCommandOptionDeclaration;
  readonly value: AppCommandOptionValue;
}

const choiceLabel = ({ declaration, value }: SummaryTextOptions) =>
  pipe(
    Array.findFirst(declaration.choices ?? [], (choice) => choice.value === value),
    Option.match({ onNone: () => String(value), onSome: ({ label }) => label }),
  );

const summaryText = (options: SummaryTextOptions) =>
  Match.value(options.value).pipe(
    Match.when({ kind: "member" }, ({ name }) => name),
    Match.when({ kind: "circle" }, ({ name }) => name),
    Match.when({ kind: "appObject" }, ({ title }) => title),
    Match.orElse(() => choiceLabel(options)),
  );

export const resolveCommandOptions = Effect.fn("appInvocations.resolveCommandOptions")(function* ({
  command,
  submitted,
  organizationId,
  invokerMemberId,
}: ResolveCommandOptionsOptions) {
  const unknown = Array.findFirst(Record.keys(submitted), (name) =>
    Array.every(command.options, (declaration) => declaration.name !== name),
  );

  if (Option.isSome(unknown)) return yield* invalid(unknown.value);

  const resolved = yield* Effect.forEach(command.options, (declaration) =>
    Option.match(Record.get(submitted, declaration.name), {
      onNone: () =>
        declaration.required
          ? Effect.fail(
              new AppInvocationRejectedError({ reason: "missing", option: declaration.name }),
            )
          : Effect.succeed(Option.none<ResolvedOption>()),
      onSome: (value) =>
        resolveOption({ declaration, value, organizationId, invokerMemberId }).pipe(
          Effect.map((resolvedValue) =>
            Option.some({
              name: declaration.name,
              value: resolvedValue,
              summary: summaryText({ declaration, value: resolvedValue }),
            }),
          ),
        ),
    }),
  );
  const values = Array.getSomes(resolved);

  return {
    values: Record.fromEntries(Array.map(values, ({ name, value }) => [name, value] as const)),
    summary: pipe(
      values,
      Array.map(({ summary }) => summary),
      Array.match({ onEmpty: () => null, onNonEmpty: Array.join(SUMMARY_SEPARATOR) }),
    ),
  };
});
