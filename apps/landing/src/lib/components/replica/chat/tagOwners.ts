import type { ChatEntry } from "$lib/components/replica/types";

interface Run {
  readonly conversation: string | null;
  readonly owner: string | null;
}

const NO_RUN: Run = { conversation: null, owner: null };

export const tagOwners = (entries: readonly ChatEntry[]) => {
  const owners = new Map<string, string>();

  entries.reduce((run, entry) => {
    if (entry.kind === "day") return NO_RUN;
    if (entry.kind !== "message" || entry.message.conversation === null) return run;

    const next =
      run.owner !== null && run.conversation === entry.message.conversation
        ? run
        : { conversation: entry.message.conversation, owner: entry.id };
    owners.set(entry.id, next.owner ?? entry.id);

    return next;
  }, NO_RUN);

  return owners;
};
