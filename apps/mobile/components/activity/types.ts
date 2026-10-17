import type { ConversationType } from "@reintersect/database/browser";
import type {
  ActivityItemState,
  ActivityReason,
  ActivitySnoozePreset,
  ActivitySubjectKind,
  ActivityTier,
  ActivityVerb,
  ConversationPhase,
} from "@reintersect/effect/schema";

export type ActivityTab = ActivityTier;

export type ActivitySnoozeChoice =
  | { readonly source: "preset"; readonly preset: ActivitySnoozePreset }
  | { readonly source: "typed"; readonly until: number };

export type ActivityLinkSource = "home_needs_line" | "home_brief" | "push";

export interface ActivityPersonView {
  readonly id: string;
  readonly name: string;
  readonly firstName: string;
  readonly image: string | null;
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
  readonly tier: ActivityTier;
  readonly reason: ActivityReason;
  readonly actor: ActivityPersonView | null;
  readonly agentKind: ConversationType | null;
  readonly circle: ActivityCircleView | null;
  readonly postId: string | null;
  readonly phase: ConversationPhase | null;
  readonly title: string | null;
  readonly titleByMachine: boolean;
  readonly verb: ActivityVerb | null;
  readonly target: string | null;
  readonly state: ActivityItemState;
  readonly newCount: number;
  readonly urgency: number;
  readonly reasonAt: number;
  readonly lastEventAt: number;
}

export type ActivityLastActionKind = "done" | "snoozed" | "dropped";

export interface ActivityLastAction {
  readonly id: string;
  readonly title: string;
  readonly kind: ActivityLastActionKind;
  readonly promiseId: string | null;
  readonly memberId: string;
  readonly at: number;
}
