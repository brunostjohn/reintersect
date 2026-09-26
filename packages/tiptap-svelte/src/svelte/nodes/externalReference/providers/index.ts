import type { ReferenceProviders } from "./types";
import { Array, Option } from "effect";
import { githubReferenceProvider } from "./github";
import { granolaReferenceProvider } from "./granola";
import { linearReferenceProvider } from "./linear";
import { reintersectReferenceProvider } from "./reintersect";
import { webReferenceProvider } from "./web";

export type * from "./types";

export const referenceProviders: ReferenceProviders = {
  github: githubReferenceProvider,
  granola: granolaReferenceProvider,
  linear: linearReferenceProvider,
  web: webReferenceProvider,
  reintersect: reintersectReferenceProvider,
};

export const referenceSlashCommands = Array.filterMap(
  Object.values(referenceProviders),
  (provider) => Option.fromNullable(provider.slashCommand),
);

export const referenceSearchFor = (query: string) =>
  Option.getOrUndefined(
    Array.findFirst(referenceSlashCommands, (command) =>
      Option.map(Option.fromNullable(command.parseQuery(query)), (parsed) => ({
        command,
        query: parsed,
      })),
    ),
  );
