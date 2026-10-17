import type {
  ActiveCustomStatus,
  MemberPresenceOverride,
  MemberStatusDuration,
} from "@reintersect/effect/schema";
import type { WhenChoice } from "@/components/time/types";
import type { ActivePresenceOverride } from "@/lib/presence/types";

export type ClearAfter = MemberStatusDuration | "keep" | "typed";

export interface CustomStatusPreset {
  readonly emoji: string;
  readonly text: string;
  readonly duration: MemberStatusDuration;
}

export interface StatusClock {
  readonly now: number;
  readonly timeZone: string;
}

export interface AccountStatusMenuActions {
  readonly editStatus: () => void;
  readonly clearStatus: () => void;
  readonly chooseOnline: () => void;
  readonly choosePreset: (override: MemberPresenceOverride, duration: MemberStatusDuration) => void;
  readonly chooseCustom: (override: MemberPresenceOverride) => void;
  readonly editProfile: () => void;
}

export interface AccountStatusMenuOptions {
  readonly customStatus: ActiveCustomStatus | null;
  readonly inCall: boolean;
  readonly override: ActivePresenceOverride | null;
  readonly actions: AccountStatusMenuActions;
}

export interface AccountStatusSheetsState {
  readonly customStatus: ActiveCustomStatus | null;
  readonly timeZone: string;
  readonly statusOpen: boolean;
  readonly closeStatus: () => void;
  readonly untilTarget: MemberPresenceOverride | null;
  readonly untilOpen: boolean;
  readonly closeUntil: () => void;
  readonly dismissUntil: () => void;
  readonly pickUntil: (choice: WhenChoice<MemberStatusDuration>) => void;
}
