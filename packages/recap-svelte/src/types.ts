import type ListTodo from "@lucide/svelte/icons/list-todo";
import type {
  CallDebriefTarget,
  CallSummary,
  CallSummarySpineSectionKind,
} from "@reintersect/calls";
import type { CallClipSource, CallClipTurn } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { Snippet } from "svelte";

export type RecapStatus =
  | "open"
  | "transcribing"
  | "summarizing"
  | "ready"
  | "skipped"
  | "failed"
  | "deleted";

export type RecapViewer = "member" | "guest";

export type RecapCallNoun = "meeting" | "call";

export type RecapPane = "summary" | "transcript" | "chat";

export type RecapListView = Exclude<RecapPane, "summary">;

export type RecapPersonKind = "member" | "guest" | "agent";

export interface RecapPerson {
  id: string;
  name: string;
  kind: RecapPersonKind;
  memberId: string | null;
  image: string | null;
  imageSrcset: string | undefined;
  joined: boolean;
  handle: string | null;
}

export interface RecapCall {
  title: string;
  subtitle: string | null;
  startedAt: number | null;
  durationSeconds: number | null;
  status: RecapStatus;
  degraded: boolean;
  degradedGapMinutes: number | null;
  summary: CallSummary | null;
  people: readonly RecapPerson[];
  viewerParticipantIds: readonly string[];
  probableRefs?: readonly string[];
  deletedBy?: string | null;
}

export interface RecapMemberCall extends RecapCall {
  circle: { emoji: string; name: string };
}

export interface RecapWorkspace {
  readonly name: string;
  readonly logo: string | null;
  readonly logoSrcset: string | undefined;
}

export interface RecapOffRecordGap {
  readonly startMs: number;
  readonly endMs: number | null;
}

export interface RecapTranscriptSegment {
  readonly id: string;
  readonly seq: number;
  readonly participantId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface RecapChatReaction {
  readonly emoji: string;
  readonly count: number;
  readonly identities: readonly string[];
}

export interface RecapChatMessage {
  readonly id: string;
  readonly participantId: string;
  readonly name: string;
  readonly body: JSONContent;
  readonly text: string;
  readonly createdAt: number;
  readonly reactions: readonly RecapChatReaction[];
}

export interface RecapTranscript {
  segments: readonly RecapTranscriptSegment[];
  chat: readonly RecapChatMessage[];
}

export interface RecapListTarget {
  readonly key: string;
}

export interface RecapPaneProps {
  readonly target: RecapListTarget | null;
}

export type RecapPanelMode = "dock" | "sheet";

export type RecapPanelVia = "button" | "timestamp" | "permalink";

export interface RecapPanelOpen {
  readonly view: RecapListView;
  readonly via: RecapPanelVia;
}

export interface RecapPanelControls {
  readonly panel: RecapListView | null;
  readonly open: (view: RecapListView) => void;
}

export interface RecapDockOptions {
  readonly active: boolean;
  readonly scroller: HTMLElement | null;
  readonly frame: HTMLElement | undefined;
}

export interface RecapPanelStart {
  readonly pane: RecapPane;
  readonly focusSeq: number | undefined;
  readonly focusMessageId: string | undefined;
}

export interface RecapPanelStateOptions {
  readonly available: boolean;
  readonly motion: boolean;
  readonly docked: boolean;
  readonly sheet: boolean;
  readonly root: HTMLElement | undefined;
  readonly column: HTMLElement | undefined;
  readonly onPanelOpen: ((open: RecapPanelOpen) => void) | undefined;
  readonly onPaneChange: ((pane: RecapPane) => void) | undefined;
  readonly onCite: ((seq: number) => void) | undefined;
}

export interface RecapItem {
  key: string;
  text: string;
  cites: readonly number[];
}

export type RecapStepSide = "them" | "us" | null;

export interface RecapActionItem extends RecapItem {
  owner: RecapPerson | null;
  ownerName: string | null;
  due: string | null;
  mine: boolean;
  probable: boolean;
  side: RecapStepSide;
  target: CallDebriefTarget;
}

export interface RecapCiteContext {
  readonly times: ReadonlyMap<number, number>;
  readonly onCite: (seq: number) => void;
}

export type RecapAnnotationSlot = Snippet<[CallDebriefTarget, RecapCiteContext]>;

export type RecapExtraRowsSlot = Snippet<[CallSummarySpineSectionKind]>;

export type RecapSummaryKind =
  | "next-steps"
  | "agreed"
  | "to-confirm"
  | "concerns"
  | "blocked"
  | "open-questions"
  | "figures"
  | "ideas"
  | "what-worked"
  | "problems"
  | "changes"
  | "updates"
  | "quotes";

export type RecapSummaryView = "all" | RecapSummaryKind;

export type RecapGlyph = typeof ListTodo;

export interface RecapViewChip {
  readonly view: RecapSummaryKind;
  readonly label: string;
  readonly icon: RecapGlyph;
  readonly count: number;
}

export interface RecapMetaPart {
  readonly label: string;
  readonly icon?: RecapGlyph;
}

export interface RecapSummarySlots {
  lede?: Snippet<[RecapCiteContext]>;
  annotation?: RecapAnnotationSlot;
  extraRows?: RecapExtraRowsSlot;
  extraRowKinds?: readonly CallSummarySpineSectionKind[];
}

export interface RecapFaceSeed {
  readonly id: string;
  readonly seed: string;
  readonly initials: string;
}

export type RecapFaceLookup = (seed: string) => string | undefined;

export interface RecapImageSource {
  readonly image: string | null | undefined;
  readonly imageTransformedAt: number | Date | null | undefined;
}

export interface RecapImages {
  readonly src: (image: string | null | undefined) => string | null;
  readonly avatarSrcset: (source: RecapImageSource) => string | undefined;
  readonly emojiSrcset: (source: RecapImageSource) => string | undefined;
}

export interface GuestRecapParticipant {
  readonly id: string;
  readonly name: string;
  readonly kind: RecapPersonKind;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
  readonly joined: boolean;
  readonly handle: string | null;
}

export interface GuestCallRecap {
  readonly call: {
    readonly title: string | null;
    readonly workspaceName: string;
    readonly workspaceLogo: string | null;
    readonly workspaceLogoTransformedAt: number | null;
    readonly startedAt: number | null;
    readonly endedAt: number | null;
    readonly durationSeconds: number | null;
    readonly degraded: boolean;
    readonly degradedGapMinutes: number | null;
  };
  readonly participants: readonly GuestRecapParticipant[];
  readonly viewerParticipantIds: readonly string[];
  readonly summary: CallSummary;
  readonly probableRefs?: readonly string[];
}

export interface RecapSegmentSlice {
  readonly seq: number;
  readonly start: number;
  readonly end: number;
}

export interface RecapTranscriptSelection {
  readonly range: Range;
  readonly slices: readonly RecapSegmentSlice[];
}

export interface RecapQuoteSpeaker {
  readonly name: string;
}

export interface RecapTranscriptQuote {
  readonly fromSeq: number;
  readonly toSeq: number;
  readonly startMs: number;
  readonly turns: readonly [CallClipTurn, ...CallClipTurn[]];
}

export interface RecapTranscriptQuoteOptions {
  readonly slices: readonly RecapSegmentSlice[];
  readonly segments: readonly RecapTranscriptSegment[];
  readonly speakers: ReadonlyMap<string, RecapQuoteSpeaker>;
}

export interface RecapClipCall {
  readonly source: CallClipSource;
  readonly title: string;
  readonly timelineOriginMs: number | null;
}

export interface RecapCopyOptions {
  readonly call: RecapClipCall | null;
  readonly segments: readonly RecapTranscriptSegment[];
  readonly speakers: ReadonlyMap<string, RecapQuoteSpeaker>;
  readonly message: (id: string) => RecapChatMessage | undefined;
}

export type RecapUnitKind = "transcript" | "chat" | "summary";

export interface RecapUnit {
  readonly kind: RecapUnitKind;
  readonly element: Element;
}

export interface RecapUnitGroup {
  readonly kind: RecapUnitKind;
  readonly first: Element;
  readonly range: Range;
}
