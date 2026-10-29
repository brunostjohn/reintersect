export type { MapCaretOptions, MapSelectionOptions } from "./cursor.ts";
export type {
  NormalizeRejectionReason,
  NormalizeViewOptions,
} from "./normalize.ts";
export type { GatesMonotoneOptions, PreservesHiddenOptions } from "./preserve.ts";
export type { RebaseView, RebaseViewOptions } from "./rebase.ts";
export type { ReconcileOptions } from "./reconcile.ts";
export type { RecreateOptions } from "./recreate.ts";
export type { RestoreAnchorsOptions } from "./restore.ts";
export type {
  AnchorEntry,
  AnchorIdFn,
  AnchorKind,
  CheckViewSafeOptions,
  CollectedAnchor,
  FoldOptions,
  FoldResult,
  FoldViewInput,
  GuardDrop,
  GuardDropReason,
  GuardStepOptions,
  LeakViolationReason,
  PendingWrite,
  Projection,
  ProjectOptions,
  RebaseCheck,
  RebaseTrial,
  Signature,
  ViewFoldRejectionReason,
  ViewFoldStatus,
} from "./types.ts";
export * from "#ops/index";
export {
  anchorKindOf,
  anchorNode,
  blockRegionKey,
  collectAnchors,
  inlineRegionKey,
} from "./anchors.ts";
export {
  ANCHOR_ID_LENGTH,
  LENS_VERSION,
  MAX_INBOUND_FRAME_BYTES,
  MAX_STORY_VIEW_NODE_SIZE,
  STORY_FRAGMENT,
} from "./constants.ts";
export { mapCaret, mapSelection } from "./cursor.ts";
export { collapseMap, expansionMap } from "./expansion.ts";
export { schemaFingerprint } from "./fingerprint.ts";
export { foldPass } from "./fold.ts";
export { guardStep } from "./guard.ts";
export { normalizeCoreIds } from "./ids.ts";
export { checkViewSafe, passesGate, storyDocGates } from "./leak.ts";
export {
  NormalizeRejection,
  NormalizeRejectionReasonSchema,
  normalizeView,
} from "./normalize.ts";
export { gatesMonotone, preservesHidden } from "./preserve.ts";
export { project } from "./project.ts";
export { rebaseView } from "./rebase.ts";
export { reconcile } from "./reconcile.ts";
export { recreateSteps } from "./recreate.ts";
export { restoreAnchors } from "./restore.ts";
export {
  GuardDropReasonSchema,
  GuardDropSchema,
  LeakViolation,
  LeakViolationReasonSchema,
  ViewFoldRejectionReasonSchema,
  ViewFoldStatusSchema,
} from "./types.ts";
