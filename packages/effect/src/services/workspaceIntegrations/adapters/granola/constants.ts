import type { GranolaWebhookEventType } from "#schema/integrations";
import type { WorkspaceSpecificsWithoutDBKeys } from "#types/workspaceIntegrations";
import { Duration } from "effect";

export const WORKSPACE_GRANOLA_SPECIFICS_SELECT = {
  accessToken: true,
  webhookId: true,
  webhookSecret: true,
  lastDeliveryAt: true,
  pollCursorAt: true,
  revokedAt: true,
} as const satisfies Record<keyof WorkspaceSpecificsWithoutDBKeys<"Granola">, true>;

export const GRANOLA_WEBHOOK_SCOPES = ["workspace"] as const;

export const GRANOLA_WEBHOOK_EVENTS = [
  "note.generated",
  "note.edited",
  "note.access_granted",
] as const satisfies ReadonlyArray<GranolaWebhookEventType>;

export const GRANOLA_POLL_INTERVAL = Duration.minutes(10);
