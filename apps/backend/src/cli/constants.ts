import { Duration } from "effect";

export const CLI_DEVICE_TTL = Duration.minutes(10);

export const CLI_DEVICE_POLL_INTERVAL_SECONDS = 5;

export const CLI_DEVICE_SLOW_DOWN_SECONDS = 5;

export const CLI_DEVICE_CODE_BYTES = 32;

export const CLI_USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";

export const CLI_USER_CODE_GROUP_LENGTH = 4;

export const CLI_DEVICE_START_LIMIT = 20;

export const CLI_DEVICE_START_WINDOW = Duration.minutes(10);

export const CLI_DEVICE_DECIDE_LIMIT = 30;

export const CLI_DEVICE_DECIDE_WINDOW = Duration.minutes(10);

export const CLI_API_KEY_LIFETIME = Duration.days(30);

export const CLI_API_KEY_NAME_PREFIX = "Reintersect CLI";

export const CLI_API_KEY_NAME_MAX_LENGTH = 32;

export const CLI_VERIFICATION_PATH = "/cli";

export const cliDeviceKey = (deviceHash: string) => `reintersect:cli:device:${deviceHash}`;

export const cliDevicePollKey = (deviceHash: string) => `reintersect:cli:device-poll:${deviceHash}`;

export const cliDeviceDecisionKey = (deviceHash: string) =>
  `reintersect:cli:device-decision:${deviceHash}`;

export const cliUserCodeKey = (userCodeHash: string) => `reintersect:cli:user-code:${userCodeHash}`;
