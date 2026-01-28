import { Effect, Schema } from "effect";
import { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import { RetoolContext } from "retoolrpc";

type Json = string | number | boolean | null | Json[] | { [property: string]: Json };
export type ObjectJson = { [property: string]: Json };

export interface RetoolRPCFunctionSpec<
  S extends Schema.Annotable.Any,
  A,
  E,
  R extends LayersProvidedByMainLiveUnmemoized,
  Run extends Effect.Effect<A, E, R>,
> {
  name: string;
  payload: S;
  run: (payload: S["Type"], ctx: RetoolContext) => Run;
}
