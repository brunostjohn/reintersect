import { CODE_STORAGE_GIT_ORIGIN, GITHUB_GIT_ORIGIN } from "@reintersect/effect/services";
import { Duration } from "effect";

export const HOSTED_GIT_TIMEOUT = Duration.seconds(60);

export const HOSTED_GIT_LOW_SPEED_BYTES_PER_SECOND = "1000";

export const HOSTED_GIT_LOW_SPEED_SECONDS = "20";

export const HOSTED_GIT_OUTPUT_LIMIT = 4000;

export const HOSTED_REPOSITORY_CONFIG_KEY = "reintersect.repository";

export const HOSTED_AGENT_IDENTITY = {
  name: "Reintersect Agent",
  email: "agent@users.noreply.reintersect.com",
} as const;

export const HOSTED_LOCAL_GIT_PATH = "/usr/sbin:/usr/bin:/sbin:/bin";

export const HOSTED_MIRROR_DIRECTORY = "/tmp/reintersect-hosted-repository.git";

export const HOSTED_MIRROR_SANDBOX_TIMEOUT = Duration.minutes(10);

export const HOSTED_MIRROR_SANDBOX_VCPUS = 2;

export const HOSTED_MIRROR_ALLOWED_HOSTS = [
  new URL(CODE_STORAGE_GIT_ORIGIN).host,
  new URL(GITHUB_GIT_ORIGIN).host,
];
