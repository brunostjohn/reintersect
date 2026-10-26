import type { ConversationType } from "@reintersect/database/browser";
import type {
  ActivityReason,
  ActivitySnoozePreset,
  ActivitySubjectKind,
  ActivityVerb,
  ConversationPhase,
} from "@reintersect/effect/schema";
import type { Snippet } from "svelte";

export type ActivityFilter = "all" | "unread";

export type ActivitySnoozeChoice =
  | { readonly source: "preset"; readonly preset: ActivitySnoozePreset }
  | { readonly source: "typed"; readonly until: number };

export type ActivityMode = "preview" | "live";

export type ActivityLoadStatus = "loading" | "ready" | "error";

export interface ActivityPersonView {
  readonly id: string;
  readonly name: string;
  readonly firstName: string;
  readonly image: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface ActivityCircleView {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly slug: string;
  readonly chat: boolean;
}

export interface ActivityEntry {
  readonly id: string;
  readonly subjectKind: ActivitySubjectKind;
  readonly subjectId: string;
  readonly reason: ActivityReason;
  readonly actor: ActivityPersonView | null;
  readonly agentKind: ConversationType | null;
  readonly circle: ActivityCircleView | null;
  readonly postId: string | null;
  readonly refiledPostId: string | null;
  readonly phase: ConversationPhase | null;
  readonly title: string | null;
  readonly titleByMachine: boolean;
  readonly verb: ActivityVerb | null;
  readonly target: string | null;
  readonly unread: boolean;
  readonly needsYou: boolean;
  readonly requestVerbs: ReadonlyArray<string | null>;
  readonly streamKey: string | null;
  readonly summary: string | null;
  readonly unavailable: boolean;
  readonly deleted: boolean;
  readonly snoozed: boolean;
  readonly lastEventAt: number;
}

export interface HeaderSlots {
  readonly reason: Snippet;
  readonly agentReason: Snippet;
  readonly actions: Snippet;
  readonly leading: Snippet;
}

export interface ActivityRowActions {
  readonly onmarkread: (entry: ActivityEntry) => void;
  readonly onmarkunread: (entry: ActivityEntry) => void;
  readonly onsnooze: (entry: ActivityEntry, choice: ActivitySnoozeChoice) => void;
  readonly ondelete: (entry: ActivityEntry) => void;
}
