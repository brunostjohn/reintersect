import type { LucideIconName } from "./lucideIcons.generated";

export const BLOCK_CATALOG_VERSION = 1;

export const APP_ICON = "app";

export type IconName = LucideIconName | typeof APP_ICON;

export type ActionIconName = Exclude<
  IconName,
  "loader" | "chevron-down" | "chevron-up" | "chevron-left" | "chevron-right" | "x"
>;

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

export type NumberFormat = "number" | "percent" | "currency" | "duration" | "bytes";

export type NumberDisplayProps =
  | {
      readonly format?: "number";
      readonly unit?: string;
      readonly currency?: never;
    }
  | {
      readonly format: "currency";
      readonly currency: string;
      readonly unit?: never;
    }
  | {
      readonly format: "percent" | "duration" | "bytes";
      readonly unit?: never;
      readonly currency?: never;
    };

export type StatusState =
  | "neutral"
  | "queued"
  | "running"
  | "success"
  | "warning"
  | "failure"
  | "done"
  | "cancelled"
  | "skipped"
  | "blocked";

export type Audience = "creator" | "admins" | { readonly members: ReadonlyArray<string> };

export interface AudienceProps {
  readonly audience?: Audience;
}

export interface ConfirmSpec {
  readonly title: string;
  readonly body?: string;
}

export interface PersonSpec {
  readonly name: string;
  readonly memberId?: string;
  readonly avatarSrc?: string;
  readonly href?: string;
}

export interface StatusSpec {
  readonly state: StatusState;
  readonly label?: string;
}

export type DateValue = string | Date;
