import type { DbObjectGroup } from "./types.ts";
import { ACTOR_SHAPE } from "./actorShape.ts";
import { AGENT_MEMORY_INDEXES } from "./agentMemoryIndexes.ts";
import { AGENT_MEMORY_PAIR_SCOPE } from "./agentMemoryPairScope.ts";
import { APPS_SHAPE } from "./appsShape.ts";
import { CALL_SCOPE } from "./callScope.ts";
import { CIRCLE_AGENT_TURN_SHAPE } from "./circleAgentTurnShape.ts";
import { CONNECT_CAPTURE } from "./connectCapture.ts";
import { CONNECT_MESSAGES } from "./connectMessages.ts";
import { CONNECT_REACTIONS } from "./connectReactions.ts";
import { CONNECT_RESOLUTION } from "./connectResolution.ts";
import { CONNECT_STRUCTURE } from "./connectStructure.ts";
import { MEMBER_ACTOR_PROFILE } from "./memberActorProfile.ts";
import { MEMBER_SORT_NAME } from "./memberSortName.ts";
import { MODEL_AUTH_SHAPE } from "./modelAuthShape.ts";
import { REFERENCE_OCCURRENCE_LATEST } from "./referenceOccurrenceLatest.ts";
import { VOICE_SHAPE } from "./voiceShape.ts";
import { ZERO_PUBLICATION } from "./zeroPublication.ts";

export {
  type CheckAgainstReferenceOptions,
  checkAgainstReference,
  type DiffDbObjectsOptions,
  diffDbObjects,
} from "./check.ts";
export { VECTOR_EXTENSION_SQL } from "./extensions.ts";
export { allObjects, fingerprintObject, normaliseSql, objectsOf } from "./fingerprint.ts";
export {
  introspectAll,
  introspectChecks,
  introspectFunctions,
  introspectPartialIndexes,
  introspectPublications,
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
export { ZERO_PUBLICATION_NAME, ZERO_PUBLICATION_TABLES } from "./zeroPublication.ts";

export const DB_OBJECT_GROUPS: ReadonlyArray<DbObjectGroup> = [
  ACTOR_SHAPE,
  MEMBER_ACTOR_PROFILE,
  AGENT_MEMORY_INDEXES,
  AGENT_MEMORY_PAIR_SCOPE,
  APPS_SHAPE,
  CALL_SCOPE,
  CIRCLE_AGENT_TURN_SHAPE,
  CONNECT_CAPTURE,
  CONNECT_REACTIONS,
  CONNECT_RESOLUTION,
  CONNECT_MESSAGES,
  CONNECT_STRUCTURE,
  MEMBER_SORT_NAME,
  MODEL_AUTH_SHAPE,
  REFERENCE_OCCURRENCE_LATEST,
  VOICE_SHAPE,
  ZERO_PUBLICATION,
];
