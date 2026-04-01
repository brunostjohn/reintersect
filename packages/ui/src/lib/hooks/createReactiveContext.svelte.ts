import { createContext } from "svelte";

export const createReactiveContext = <K, T>(key: K, initialValue: T) => {
  const value = $state({ current: initialValue });

  const [get, set] = createContext<{ current: T }>();

  return [
    get,
    () => {
      set({ current: initialValue });

      return {
        get current() {
          return value.current;
        },
        set current(v: T) {
          value.current = v;
        },
      };
    },
  ];
};
