import type { AppMember } from "./types";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

class AppMembersStore {
  #membersQuery;
  #current;

  constructor() {
    this.#membersQuery = useZeroQuery(() => queries.orgs.orgMembers({}));
    this.#current = $derived(
      new Map<string, AppMember>(
        (this.#membersQuery.current ?? []).map((member) => [
          member.id,
          { id: member.id, name: member.user?.name ?? "" },
        ]),
      ),
    );
  }

  get current() {
    return this.#current;
  }
}

export const useAppMembers = () => new AppMembersStore();
