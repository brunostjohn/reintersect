import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import type { ChatAuthor } from "$lib/components/circleChat/types";
import type { PromiseMachineChange } from "$lib/components/dms/promises/promiseMachine";
import type { PromiseState } from "$lib/components/dms/promises/promises";
import type { PersonPromiseView } from "$lib/components/persons/types";

export type DmContextPlacement = "side" | "drawer";

export type DmContextStatus = "loading" | "error" | "ready";

export type DmWaitingSide = "viewer" | "partner" | "both";

export interface DmContextToggleState {
  readonly open: boolean;
  readonly toggle: () => void;
}

export interface ContextCircleRef {
  readonly name: string;
  readonly emoji: string;
}

export interface ContextCall {
  readonly id: string;
  readonly title: string | null;
  readonly live: boolean;
  readonly scheduledFor: number | null;
  readonly circle: ContextCircleRef | null;
  readonly href: string;
}

export interface ContextPromise {
  readonly id: string;
  readonly text: string;
  readonly owner: ChatAuthor;
  readonly mine: boolean;
  readonly dueAt: number | null;
  readonly href: string | null;
  readonly state: PromiseState;
  readonly machine: PromiseMachineChange | null;
  readonly citedHref: string | null;
  readonly canReopen: boolean;
  readonly probable: boolean;
}

export interface ContextWaiting {
  readonly id: string;
  readonly title: string;
  readonly machineTitle: boolean;
  readonly side: DmWaitingSide;
  readonly circle: ContextCircleRef | null;
  readonly lastMessageAt: number;
  readonly href: string;
}

export interface ContextDecision {
  readonly id: string;
  readonly title: string;
  readonly circle: ContextCircleRef;
  readonly decidedAt: number;
  readonly href: string;
}

export interface ContextAgentChat {
  readonly id: string;
  readonly title: string | null;
  readonly mine: boolean;
  readonly lastMessageAt: number;
  readonly href: string;
}

export interface ContextCircle {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly counterpart: ConnectPeerIdentity | null;
  readonly href: string;
}

export interface ContextMemory {
  readonly id: string;
  readonly text: string;
}

export interface DmContextSections {
  readonly call: ContextCall | null;
  readonly promises: ReadonlyArray<ContextPromise>;
  readonly externalPromises: ReadonlyArray<PersonPromiseView>;
  readonly waiting: ReadonlyArray<ContextWaiting>;
  readonly decisions: ReadonlyArray<ContextDecision>;
  readonly agentChats: ReadonlyArray<ContextAgentChat>;
  readonly circles: ReadonlyArray<ContextCircle>;
  readonly memories: ReadonlyArray<ContextMemory>;
}
