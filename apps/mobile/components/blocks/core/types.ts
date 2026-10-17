import type {
  BlockUiAttribution,
  DispatchNotice,
  DispatchOutcome,
  IntegrationBlockInactiveReason,
  IntegrationBlockInputValue,
  IntegrationBlockInputValues,
  IntegrationBlockMode,
  IntegrationBlockTally,
  IntegrationBlockView,
  IntegrationBlockVoter,
  SearchOutcome,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";

export type BlockNodeRenderer = (props: NodeRendererProps) => ReactNode;

export type BlockNodeRenderers = Readonly<Record<string, BlockNodeRenderer>>;

export interface BlockSession {
  readonly mode: IntegrationBlockMode;
  readonly writable: boolean;
  readonly block: IntegrationBlockView | undefined;
  readonly viewer: IntegrationBlockVoter | undefined;
  viewerValue(input: string): IntegrationBlockInputValue | undefined;
  tallies(input: string): ReadonlyArray<IntegrationBlockTally> | undefined;
  setViewerValue(input: string, value: IntegrationBlockInputValue): void;
  dispatch(ref: string, input?: IntegrationBlockInputValues): Promise<DispatchOutcome>;
  search(ref: string, query: string): Promise<SearchOutcome>;
}

export interface BlockStore {
  readonly scope: string;
  value(name: string): IntegrationBlockInputValue | undefined;
  valueOr(name: string, fallback: IntegrationBlockInputValue): IntegrationBlockInputValue;
  text(name: string): string | undefined;
  flag(name: string): boolean | undefined;
  choices(name: string): ReadonlyArray<string> | undefined;
  option(name: string): string | null | undefined;
  has(name: string): boolean;
  set(name: string, value: IntegrationBlockInputValue): void;
  reset(names: ReadonlyArray<string>): void;
  error(name: string): string | undefined;
  setErrors(errors: { readonly [name: string]: string }): void;
  clearErrors(names: ReadonlyArray<string>): void;
  collect(defaults: IntegrationBlockInputValues): IntegrationBlockInputValues;
  tab(key: string): string | undefined;
  selectTab(key: string, value: string): void;
}

export interface BlockFrameHost {
  readonly attribution?: BlockUiAttribution;
  readonly bare: boolean;
  readonly fromDevInstall: boolean;
  readonly headingBase?: 2 | 3 | 4;
  readonly inactive?: IntegrationBlockInactiveReason;
}

export interface BlockSections {
  has(handle: string): boolean;
  isOpen(handle: string): boolean | undefined;
  setOpen(handle: string, open: boolean): void;
  toggle(handle: string): void;
}

export interface DispatchFeedback {
  readonly message?: DispatchNotice;
  readonly openUrl?: string;
  clear(): void;
  fail(text: string): void;
  report(outcome: DispatchOutcome): void;
}

export interface BlockFormHost {
  readonly feedback: DispatchFeedback;
  readonly submitting: boolean;
  submit(): void;
}

export interface ControlGroup {
  readonly feedback: DispatchFeedback;
}
