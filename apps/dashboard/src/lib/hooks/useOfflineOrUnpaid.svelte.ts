import type { ConnectionState } from "@reintersect/database/zero";
import { queries } from "@reintersect/backend/zero";
import { useZero, useZeroQuery } from "$lib/components/zero";

export class UseOfflineOrUnpaidStore {
  #connectionState = $state<ConnectionState>({ name: "connected" });
  #subscriptionsQuery = useZeroQuery((ctx) =>
    queries.orgs.subscriptions({ orgId: ctx.orgId, memberId: ctx.memberId }),
  );
  #isUnpaid = $derived(this.#subscriptionsQuery.current?.status === "cancelled");

  constructor() {
    const z = useZero();

    $effect(() => {
      const unsub = z.current.connection.state.subscribe((state) => {
        this.#connectionState = state;
      });

      return () => unsub();
    });
  }

  get current() {
    return this.#connectionState.name !== "connected" || this.#isUnpaid;
  }

  get reason() {
    if (this.#connectionState.name !== "connected") return "offline";
    if (this.#isUnpaid) return "unpaid";

    return null as never;
  }

  get connectionState() {
    return this.#connectionState;
  }

  get isUnpaid() {
    return this.#isUnpaid;
  }
}

export const useOfflineOrUnpaid = () => new UseOfflineOrUnpaidStore();
