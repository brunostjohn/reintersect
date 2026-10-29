import { Array, Effect, HashMap } from "effect";
import { STORY_REGATE_REF_CHUNK } from "./contract.ts";

const chunksOfIds = (ids: ReadonlyArray<string>) =>
  Array.chunksOf(Array.dedupe(ids), STORY_REGATE_REF_CHUNK);

export const inRefChunks = <A, E, R>(
  ids: ReadonlyArray<string>,
  load: (chunk: ReadonlyArray<string>) => Effect.Effect<ReadonlyArray<A>, E, R>,
) => Effect.map(Effect.forEach(chunksOfIds(ids), load), (chunks) => Array.flatten(chunks));

export const mapInRefChunks = <V, E, R>(
  ids: ReadonlyArray<string>,
  load: (chunk: ReadonlyArray<string>) => Effect.Effect<HashMap.HashMap<string, V>, E, R>,
) =>
  Effect.map(Effect.forEach(chunksOfIds(ids), load), (maps) =>
    HashMap.fromIterable(Array.flatMap(maps, (map) => Array.fromIterable(map))),
  );
