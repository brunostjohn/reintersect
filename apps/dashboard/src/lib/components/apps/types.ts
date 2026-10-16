import type KeyRound from "@lucide/svelte/icons/key-round";
import type { AppConsentAccessSchema } from "@reintersect/backend/client";

export type AppConsentAccess = typeof AppConsentAccessSchema.Type;

export type AppScope = AppConsentAccess["scopes"][number];

export type AppEvent = AppConsentAccess["events"][number];

export type AppMessageActionContext = AppConsentAccess["messageActions"][number]["context"];

export type ActionHint = "readOnly" | "writes" | "destructive";

export interface ActionHints {
  readonly readOnly: boolean;
  readonly destructive: boolean;
}

export interface AppAccessDomain {
  readonly domain: string;
  readonly verified?: boolean;
}

export type AppAccessListing = Omit<AppConsentAccess, "domains"> & {
  readonly domains: ReadonlyArray<AppAccessDomain>;
};

export type AppAccessBlock = AppAccessListing["blocks"][number];

export type AppAccessAction = AppAccessListing["actions"][number];

export type AppAccessTone = "muted" | "destructive" | "success" | "warning";

export interface AppAccessQualifier {
  readonly label: string;
  readonly icon: typeof KeyRound;
  readonly tone: AppAccessTone;
}

export type AppAccessVariant = "panel" | "section";
