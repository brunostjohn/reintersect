import type { Snippet } from "svelte";
import type { AllParts } from "$lib/components/agents/parts/types";
import type { ConversationSpec } from "$lib/components/circleChat/pane/paneStoryFixtures";
import type { DmStoryMessage } from "$lib/components/dms/dmStoryFixtures";
import type {
  LabAgentKind,
  LabPerson,
  LabStack,
  LabStatus,
} from "$lib/components/notificationsLab/types";

export type { LabStatus };

export type ActivityTab = "needsYou" | "worthKnowing";

export type ActivityMode = "preview" | "live";

export type ActivityFocus = "list" | "reply";

export interface ActivitySurfaceSetup {
  readonly tab?: ActivityTab;
  readonly selected?: string;
  readonly mode?: ActivityMode;
  readonly pushed?: boolean;
  readonly focus?: ActivityFocus;
}

export interface AgentTranscript {
  readonly agent: LabAgentKind;
  readonly author: LabPerson;
  readonly prompt: string;
  readonly parts: ReadonlyArray<AllParts>;
}

export type ActivityTarget =
  | { readonly kind: "conversation"; readonly spec: ConversationSpec; readonly messageId: string }
  | {
      readonly kind: "dm";
      readonly partner: LabPerson;
      readonly messages: ReadonlyArray<DmStoryMessage>;
      readonly messageId: string;
    }
  | { readonly kind: "agent"; readonly transcript: AgentTranscript }
  | { readonly kind: "recap" }
  | { readonly kind: "preview" };

export interface ActivityItem {
  readonly stack: LabStack;
  readonly target: ActivityTarget;
}

export interface HeaderSlots {
  readonly reason: Snippet;
  readonly agentReason: Snippet;
  readonly actions: Snippet;
  readonly leading: Snippet;
}
