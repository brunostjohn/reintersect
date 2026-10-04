import type { GranolaMemberData } from "./types";
import { useReferenceDataAdapter } from "./dataAdapter";

class MemberDirectory {
  #query;
  #byEmail: ReadonlyMap<string, GranolaMemberData>;

  constructor(emails: () => readonly string[]) {
    const wanted = $derived(new Set(emails()));
    this.#query = useReferenceDataAdapter()?.useGranolaMembers?.(() =>
      wanted.size === 0 ? undefined : { emails: [...wanted] },
    );
    this.#byEmail = $derived.by(() => {
      const found = new Map<string, GranolaMemberData>();
      if (wanted.size === 0) return found;

      for (const member of this.#query?.current ?? []) {
        const email = member.email.trim().toLowerCase();
        if (email === "" || !wanted.has(email) || found.has(email)) continue;

        found.set(email, member);
      }

      return found;
    });
  }

  member(email: string | undefined) {
    return email === undefined ? undefined : this.#byEmail.get(email);
  }
}

export type GranolaMemberDirectory = InstanceType<typeof MemberDirectory>;

export const useGranolaMembers = (emails: () => readonly string[]) => new MemberDirectory(emails);
