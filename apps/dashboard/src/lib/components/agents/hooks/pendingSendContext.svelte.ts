import type { PendingSend } from "./pendingSendTypes";
import { createContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const [usePendingSendContext, setPendingSendContext] =
  createContext<SvelteMap<string, PendingSend>>();

export const providePendingSendContext = () =>
  setPendingSendContext(new SvelteMap<string, PendingSend>());

export { usePendingSendContext };
