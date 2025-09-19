import { useZero as useZeroGeneric } from "./ZeroProvider.svelte";
import type { Schema, Mutators } from "@reintersect/backend/zeroSchema";

export const useZero = () => useZeroGeneric<Schema, Mutators>();
