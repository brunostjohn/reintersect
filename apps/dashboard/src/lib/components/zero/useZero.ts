import type { Schema } from "@reintersect/zero";
import { useZero as useZeroGeneric } from "@reintersect/zero-svelte";

export const useZero = () => useZeroGeneric<Schema>();
