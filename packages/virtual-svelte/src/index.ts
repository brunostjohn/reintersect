export type {
  Range,
  ScrollToOptions,
  VirtualItem,
  VirtualizerOptions,
} from "@tanstack/virtual-core";
export type { CorrectionBudgetOptions } from "./correctionBudget";
export type { GateFlush, GateFlushContext } from "./gestureGate";
export type { InputSensorsOptions } from "./inputSensors.svelte";
export type { WithPrependAnchorOptions } from "./prependAnchor";
export type { ScrollControlOptions } from "./scrollControl";
export type { ScrollOwnershipOptions, WritePaths, WritePathsOptions } from "./scrollOwnership";
export type {
  ClampedWrite,
  LedgerListener,
  ReconcileWriteOptions,
  RecordedScrollToOptions,
  ScrollWriteKind,
  WriteCapture,
} from "./scrollWriteLedger";
export type { SizeAdjustHook } from "./sizeAdjustHooks";
export type { OwnershipState, ProgOwner, SensorEvent, SensorKind, SensorListener } from "./types";
export type { AdapterOptions, RunesVirtualizerOptions, VirtualKey } from "./virtualizer.svelte";
export { defaultRangeExtractor } from "@tanstack/virtual-core";
export { CorrectionBudget } from "./correctionBudget";
export { GestureGate } from "./gestureGate";
export { InputSensors } from "./inputSensors.svelte";
export { measureRow } from "./measureRow.attachment";
export { withPrependAnchor } from "./prependAnchor";
export { createScrollControl } from "./scrollControl";
export { createWritePaths, ScrollOwnership } from "./scrollOwnership";
export {
  ledgerScrollIO,
  recordedScrollTo,
  SCROLL_WRITE_TOLERANCE_PX,
  ScrollWriteLedger,
} from "./scrollWriteLedger";
export { RunesVirtualizer } from "./virtualizer.svelte";
