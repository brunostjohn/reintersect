import { useZero } from "$lib/components/zero";
import { watch } from "runed";

class ZeroOfflineStore {
  #isOnline = $state(true);

  constructor() {
    const z = useZero();

    watch(
      () => z.current,
      () => {
        const unsubscribe = z.current.onOnline((isOnline) => {
          this.#isOnline = isOnline;
        });

        return () => unsubscribe();
      }
    );
  }

  get isOnline() {
    return this.#isOnline;
  }
}

export const useZeroOffline = () => new ZeroOfflineStore();
