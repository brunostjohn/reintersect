import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

class WorkspacePlanStore {
  readonly #subscriptionsQuery = useZeroQuery(() => queries.orgs.subscriptions());
  readonly #status = $derived(this.#subscriptionsQuery.current?.status);
  readonly #paid = $derived(this.#status === "active" || this.#status === "past_due");

  get paid() {
    return this.#paid;
  }
}

export const useWorkspacePlan = () => new WorkspacePlanStore();
