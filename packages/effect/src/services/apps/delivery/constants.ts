import { Duration } from "effect";

export const APP_LIFECYCLE_TIMEOUT = Duration.seconds(15);

export const APP_INVOCATION_ANSWER_DEADLINE = Duration.seconds(30);

export const APP_INVOCATION_RESPOND_WINDOW = Duration.minutes(15);

export const APP_PRIVATE_ANSWER_TTL = Duration.hours(24);

export const APP_DELIVERY_RESPONSE_MAX_BYTES = 1_048_576;

export const APP_DELIVERY_USER_AGENT = "ReintersectWebhooks/1.0 (+https://reintersect.com)";

export const APP_DELIVERY_LOCALE = "en";

export const APP_DELIVERY_TIME_ZONE = "UTC";

export const APP_INTERACTION_TOKEN_FIELD = "interactionToken";
