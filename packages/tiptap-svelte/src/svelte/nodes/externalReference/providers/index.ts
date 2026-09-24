import type { ReferenceProviders, ReferenceSlashCommand } from "./types";
import { githubReferenceProvider } from "./github";
import { granolaReferenceProvider } from "./granola";
import { linearReferenceProvider } from "./linear";

export type * from "./types";

export const referenceProviders: ReferenceProviders = {
  github: githubReferenceProvider,
  granola: granolaReferenceProvider,
  linear: linearReferenceProvider,
};

export const referenceSlashCommands: readonly ReferenceSlashCommand[] = Object.values(
  referenceProviders,
).map((provider) => provider.slashCommand);

export const referenceSearchFor = (query: string) => {
  for (const command of referenceSlashCommands) {
    const parsed = command.parseQuery(query);
    if (parsed !== undefined) return { command, query: parsed };
  }

  return undefined;
};
