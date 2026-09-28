import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

class WorkspacePlanStore {
  readonly #subscriptionsQuery = useZeroQuery(() => queries.orgs.subscriptions());
  readonly #status = $derived(this.#subscriptionsQuery.current?.status);
  readonly #paid = $derived(this.#status === "active" || this.#status === "past_due");
  readonly #resolved = $derived(
    this.#subscriptionsQuery.current !== undefined ||
      this.#subscriptionsQuery.details?.type === "complete",
  );

  get paid() {
    return this.#paid;
  }

  get resolved() {
    return this.#resolved;
  }
}

export const useWorkspacePlan = () => new WorkspacePlanStore();
