import { userDisplayName } from "@reintersect/effect/clientUtils";
import { queries } from "@reintersect/zero";
import { useZeroQuery, ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { hasContext } from "svelte";
import { useOptionalMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";

interface GranolaMemberRow {
  readonly id: string;
  readonly user?: {
    readonly email?: string | null;
    readonly firstName?: string | null;
    readonly image?: string | null;
    readonly lastName?: string | null;
    readonly name?: string | null;
  } | null;
}

export interface GranolaMember {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string | undefined;
}

const GRANOLA_MEMBER_TTL = "1m";

class MemberDirectory {
  readonly #resolveImage = useOptionalMentionAdapter()?.imageResolver;
  #query;
  #byEmail: ReadonlyMap<string, GranolaMember>;

  constructor(emails: () => readonly string[]) {
    const wanted = $derived(new Set(emails()));
    this.#query = hasContext(ZERO_CONTEXT_KEY)
      ? useZeroQuery(
          () => (wanted.size === 0 ? undefined : queries.orgs.orgMembers({ search: undefined })),
          { ttl: GRANOLA_MEMBER_TTL },
        )
      : undefined;
    this.#byEmail = $derived.by(() => {
      const found = new Map<string, GranolaMember>();
      if (wanted.size === 0) return found;

      for (const row of (this.#query?.current ?? []) as readonly GranolaMemberRow[]) {
        const email = row.user?.email?.trim().toLowerCase();
        if (email === undefined || email === "" || !wanted.has(email) || found.has(email)) continue;

        found.set(email, {
          id: row.id,
          name: userDisplayName(row.user, ""),
          imageUrl: this.#resolveImage?.(row.user?.image),
        });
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
