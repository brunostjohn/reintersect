import type { ShellRead } from "#agentTranscript/types";
import { Array, Match, Option, Predicate, pipe, Schema } from "effect";
import { parseShellReads } from "#agentTranscript/shellReads";

const SINGLE_QUOTED_WRAPPER = /^\/bin\/(?:ba|z)?sh -lc '((?:[^']|'\\'')*)'$/su;

const DOUBLE_QUOTED_WRAPPER = /^\/bin\/(?:ba|z)?sh -lc "((?:[^"\\]|\\.)*)"$/su;

const DOUBLE_QUOTED_ESCAPE = /\\([\\"$`])/gu;

const NullableText = Schema.optional(Schema.NullOr(Schema.String));

const CommandAction = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("read"),
    command: Schema.String,
    name: NullableText,
    path: NullableText,
  }),
  Schema.Struct({ type: Schema.Literal("listFiles"), command: Schema.String, path: NullableText }),
  Schema.Struct({
    type: Schema.Literal("search"),
    command: Schema.String,
    query: NullableText,
    path: NullableText,
  }),
  Schema.Struct({ type: Schema.Literal("unknown"), command: Schema.String }),
);

const CommandActions = Schema.Struct({ commandActions: Schema.NonEmptyArray(CommandAction) });

export const unwrapShellCommand = (command: string) =>
  pipe(
    Option.map(Option.fromNullable(SINGLE_QUOTED_WRAPPER.exec(command)?.[1]), (inner) =>
      inner.replaceAll(`'\\''`, "'"),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(DOUBLE_QUOTED_WRAPPER.exec(command)?.[1]), (inner) =>
        inner.replace(DOUBLE_QUOTED_ESCAPE, "$1"),
      ),
    ),
    Option.getOrElse(() => command),
  );

const present = (text: string | null | undefined) => text ?? undefined;

const actionRead = (action: typeof CommandAction.Type) =>
  Match.value(action).pipe(
    Match.discriminatorsExhaustive("type")({
      read: ({ path, name }) =>
        Option.map(
          Option.fromNullable(path ?? name),
          (file): ShellRead => ({ kind: "read", path: file }),
        ),
      listFiles: ({ path }) => Option.some<ShellRead>({ kind: "list", path: present(path) }),
      search: ({ query, path }) =>
        Option.some<ShellRead>({ kind: "search", query: present(query), path: present(path) }),
      unknown: () => Option.none<ShellRead>(),
    }),
  );

const reportedReads = (input: unknown) =>
  pipe(
    Schema.decodeUnknownOption(CommandActions)(input),
    Option.flatMap(({ commandActions }) => Option.all(Array.map(commandActions, actionRead))),
    Option.filter(Array.isNonEmptyReadonlyArray),
  );

export const commandReads = (input: unknown, command: string) =>
  Predicate.hasProperty(input, "commandActions") ? reportedReads(input) : parseShellReads(command);
