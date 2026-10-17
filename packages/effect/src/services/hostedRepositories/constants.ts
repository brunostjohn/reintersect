import type { CodeStorageRefPolicy } from "#services/codeStorage/index";
import { Duration } from "effect";

export const HOSTED_REPOSITORY_DEFAULT_BRANCH = "main";

export const HOSTED_REPOSITORY_RETENTION = Duration.days(7);

export const HOSTED_REPOSITORY_MOVE_STALL = Duration.hours(1);

export const HOSTED_REPOSITORY_SWEEP_BATCH = 50;

export const HOSTED_REPOSITORY_GITHUB_NAME_ATTEMPTS = 10;

export const HOSTED_REPOSITORY_GITHUB_NAME_MAX = 96;

export const HOSTED_REPOSITORY_FALLBACK_NAME = "reintersect-app";

export const HOSTED_REPOSITORY_APP_ID_VARIABLE = "REINTERSECT_APP_ID";

export const HOSTED_REPOSITORY_APP_TRUST_LIMIT = 10;

export const HOSTED_REPOSITORY_DESCRIPTION = "Created by Reintersect";

export const CODE_STORAGE_NO_FORCE_PUSH = [
  { pattern: "*", ops: ["no-force-push"] },
] as const satisfies ReadonlyArray<CodeStorageRefPolicy>;
