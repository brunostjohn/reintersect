import { Effect, Schema } from "effect";
import reference from "./reference.json";
import { DbIntrospection } from "./types.ts";

export const loadReferenceShapes = () =>
  Schema.decodeUnknown(DbIntrospection)(reference).pipe(
    Effect.orDie,
    Effect.withSpan("dbObjects.loadReferenceShapes"),
  );
