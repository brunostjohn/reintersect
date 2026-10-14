import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { IDLE_ARM_TIMEOUT_MS, useIdleArmed } from "./useIdleArmed.svelte";

export const useStartupIdle = () => {
  const startup = useAppStartup();
  const idle = useIdleArmed(IDLE_ARM_TIMEOUT_MS, () => !startup?.pending);
  const ready = $derived(idle.current && !startup?.pending);

  return {
    get current() {
      return ready;
    },
  };
};
