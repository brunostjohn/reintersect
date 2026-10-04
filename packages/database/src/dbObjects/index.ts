import type { DbObjectGroup } from "./types.ts";
import { ACTOR_SHAPE } from "./actorShape.ts";
import { AGENT_MEMORY_INDEXES } from "./agentMemoryIndexes.ts";
import { CONNECT_CAPTURE } from "./connectCapture.ts";
import { CONNECT_REACTIONS } from "./connectReactions.ts";
import { CONNECT_RESOLUTION } from "./connectResolution.ts";

export {
  type CheckAgainstReferenceOptions,
  checkAgainstReference,
  type DiffDbObjectsOptions,
  diffDbObjects,
} from "./check.ts";
export { allObjects, fingerprintObject, normaliseSql, objectsOf } from "./fingerprint.ts";
export {
  introspectAll,
  introspectChecks,
  introspectFunctions,
  introspectPartialIndexes,
  introspectTriggers,
} from "./introspect.ts";
export { missingOrStaleMarkers, readMigrationMarkers } from "./migrationMarkers.ts";
export { loadReferenceShapes } from "./reference.ts";
export {
  markerLine,
  renderAll,
  renderGroup,
  renderObject,
  renderObjects,
  renderStatements,
} from "./render.ts";
export * from "./types.ts";

export const DB_OBJECT_GROUPS: ReadonlyArray<DbObjectGroup> = [
  ACTOR_SHAPE,
  AGENT_MEMORY_INDEXES,
  CONNECT_CAPTURE,
  CONNECT_REACTIONS,
  CONNECT_RESOLUTION,
];
