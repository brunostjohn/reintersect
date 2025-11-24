import { useZero as useZeroGeneric } from "./ZeroProvider.svelte";
import type { Schema } from "@reintersect/backend/zeroSchema";

export const useZero = () => useZeroGeneric<Schema>();
