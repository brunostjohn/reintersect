import type { AppTokenKind } from "./errors";
import { Duration } from "effect";

export const APP_WEBHOOK_ID_HEADER = "webhook-id";
export const APP_WEBHOOK_TIMESTAMP_HEADER = "webhook-timestamp";
export const APP_WEBHOOK_SIGNATURE_HEADER = "webhook-signature";
export const APP_DELIVERY_CLASS_HEADER = "reintersect-delivery";
export const APP_INSTALL_HEADER = "reintersect-install";

export const APP_WEBHOOK_SECRET_PREFIX = "whsec_";
export const APP_WEBHOOK_SIGNATURE_VERSION = "v1";
export const APP_SIGNATURE_TOLERANCE = Duration.minutes(5);

export const APP_INSTALL_TOKEN_PREFIX = "reiapp_";
export const APP_INTERACTION_TOKEN_PREFIX = "reiint_";
export const APP_CALL_TOKEN_TTL = Duration.minutes(5);
export const APP_INSTALL_TOKEN_TTL = Duration.hours(1);
export const APP_INTERACTION_TOKEN_TTL = Duration.minutes(15);
export const APP_TOKEN_CLOCK_SKEW = Duration.seconds(30);

export const APP_TOKEN_TYPES = {
  call: "rei-call+jwt",
  install: "rei-install+jwt",
  interaction: "rei-interaction+jwt",
} as const satisfies Record<AppTokenKind, string>;
