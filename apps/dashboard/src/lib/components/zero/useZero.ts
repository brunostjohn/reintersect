import type { Schema } from "@reintersect/backend/zero";
import { useZero as useZeroGeneric } from "$lib/components/zero/ZeroProvider.svelte";

export const useZero = () => useZeroGeneric<Schema>();

export const ZERO_CONTEXT_KEY = Symbol.for("zero-provider");
