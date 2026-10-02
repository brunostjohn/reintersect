import type { ShellRead } from "@reintersect/database/agentTranscript";
import type { CodingToolName } from "$lib/components/agents/parts/codingActivity";
import type { HarnessCommandResult, HarnessToolPart } from "./types";
import { commandReads, PREVIEW_COMMAND_MAX_LENGTH } from "@reintersect/database/agentTranscript";
import { Array, Match, Option, Struct } from "effect";
import { harnessCodingPart } from "./harnessCodingPart";

interface ReadCommandPartsOptions {
  readonly part: HarnessToolPart;
  readonly command: string;
  readonly result: Option.Option<HarnessCommandResult>;
}

interface ReadPartsOptions {
  readonly part: HarnessToolPart;
  readonly reads: Array.NonEmptyReadonlyArray<ShellRead>;
  readonly output?: string;
}

const NO_MATCHES_EXIT_CODE = 1;

const TOOLS = {
  read: "ReadFile",
  search: "SearchFiles",
  list: "ListFiles",
} as const satisfies Record<ShellRead["kind"], CodingToolName>;

const isSearchMiss = (reads: ReadonlyArray<ShellRead>, { exitCode }: HarnessCommandResult) =>
  exitCode === NO_MATCHES_EXIT_CODE && reads.every(({ kind }) => kind === "search");

const isCleanExit = ({ status, exitCode }: HarnessCommandResult) =>
  status === "completed" && (exitCode === undefined || exitCode === 0);

const readInput = (read: ShellRead) =>
  Match.value(read).pipe(
    Match.discriminatorsExhaustive("kind")({
      read: ({ path }) => ({ path }),
      search: ({ query, path }) => ({
        ...(query === undefined ? {} : { query }),
        ...(path === undefined ? {} : { path }),
      }),
      list: ({ path }) => (path === undefined ? {} : { path }),
    }),
  );

const readParts = ({ part, reads, output }: ReadPartsOptions) =>
  Array.map(reads, (read, index) =>
    harnessCodingPart({
      part: {
        ...Struct.omit(part, "errorText"),
        toolCallId: index === 0 ? part.toolCallId : `${part.toolCallId}:${index}`,
      },
      tool: TOOLS[read.kind],
      input: readInput(read),
      output,
    }),
  );

const splitReads = (part: HarnessToolPart, command: string) =>
  Option.flatMap(
    Option.liftPredicate(command, (unwrapped) => unwrapped.length < PREVIEW_COMMAND_MAX_LENGTH),
    (unwrapped) => commandReads(part.input, unwrapped),
  );

export const readCommandParts = ({ part, command, result }: ReadCommandPartsOptions) =>
  Option.flatMap(splitReads(part, command), (reads) =>
    Option.match(result, {
      onNone: () => Option.some(readParts({ part, reads })),
      onSome: (settled) =>
        isCleanExit(settled) || isSearchMiss(reads, settled)
          ? Option.some(
              readParts({
                part: { ...part, state: "output-available" },
                reads,
                output: settled.output ?? "",
              }),
            )
          : Option.none(),
    }),
  );
