import { createContext } from "svelte";

class ActiveCircleContext {
  circleId = $state<string | null>(null);

  register(circleId: string) {
    this.circleId = circleId;

    return () => {
      if (this.circleId === circleId) this.circleId = null;
    };
  }
}

const [getActiveCircleContext, setContext] = createContext<ActiveCircleContext>();

export const setActiveCircleContext = () => setContext(new ActiveCircleContext());

export const useActiveCircle = () => getActiveCircleContext();

export const registerActiveCircle = (getCircleId: () => string | null | undefined) => {
  const context = getActiveCircleContext();

  $effect(() => {
    const circleId = getCircleId();
    if (!circleId) return;

    return context.register(circleId);
  });
};
