import { useZero as useZeroGeneric } from "./ZeroProvider.svelte";
import type { Schema } from "@reintersect/backend/zeroSchema";

export const useZero = () => useZeroGeneric<Schema>();

export const ZERO_CONTEXT_KEY = Symbol.for("zero-provider");
