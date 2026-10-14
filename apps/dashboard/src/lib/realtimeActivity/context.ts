import type { RealtimeActivityStore } from "./store.svelte";
import { createContext } from "svelte";

export const [useRealtimeActivity, setRealtimeActivityStore] =
  createContext<RealtimeActivityStore>();
