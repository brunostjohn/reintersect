import type { ReferenceSlashCommand } from "./types";
import { Array, Option } from "effect";
import { githubSlashCommand } from "./github";
import { granolaSlashCommand } from "./granola";
import { linearSlashCommand } from "./linear";

export const referenceSlashCommands: ReadonlyArray<ReferenceSlashCommand> = [
  githubSlashCommand,
  granolaSlashCommand,
  linearSlashCommand,
];

export const referenceSearchFor = (query: string) =>
  Option.getOrUndefined(
    Array.findFirst(referenceSlashCommands, (command) =>
      Option.map(Option.fromNullable(command.parseQuery(query)), (parsed) => ({
        command,
        query: parsed,
      })),
    ),
  );
