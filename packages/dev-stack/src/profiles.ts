import { Effect } from "effect";
import { waitFor } from "#compose";
import { memoPort, previewPort, sharedPort } from "#identity";
import {
  StackConfigurationError,
  type StackLease,
  type StackProfile,
  type StackRuntime,
} from "#types";

const SUPPORTED_PROFILES: ReadonlyArray<StackProfile> = [
  "connect",
  "desktop",
  "landing",
  "memo",
  "mobile",
  "observability",
  "previews",
];

const profileFilters: Record<Exclude<StackProfile, "observability">, string> = {
  connect: "@reintersect/connect",
  desktop: "@reintersect/desktop",
  landing: "@reintersect/landing",
  memo: "@reintersect/memo",
  mobile: "@reintersect/mobile",
  previews: "@reintersect/preview-url-proxy",
};

export const normalizeProfiles = Effect.fn("devStack.normalizeProfiles")(
  (profiles: ReadonlyArray<string>) => {
    const unknownProfile = profiles.find(
      (profile) => !SUPPORTED_PROFILES.some((supported) => supported === profile),
    );
    return unknownProfile
      ? Effect.fail(
          new StackConfigurationError({ message: `Unknown stack profile: ${unknownProfile}` }),
        )
      : Effect.succeed(SUPPORTED_PROFILES.filter((profile) => profiles.includes(profile)));
  },
);

export const profilesMatch = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  left.length === right.length && left.every((profile, index) => profile === right[index]);

export const watcherFilters = (profiles: ReadonlyArray<StackProfile>) => [
  "@reintersect/dashboard",
  "@reintersect/backend",
  "@reintersect/background-jobs",
  "@reintersect/shared",
  ...profiles.flatMap((profile) => (profile === "observability" ? [] : [profileFilters[profile]])),
];

export const waitForHostServices = Effect.fn("devStack.waitForHostServices")(
  (runtime: StackRuntime, lease: StackLease, profiles: ReadonlyArray<StackProfile>) =>
    waitFor(runtime, lease, [
      `http-get://127.0.0.1:${lease.ports.dev.dashboard}`,
      `http-get://127.0.0.1:${lease.ports.dev.backend}/healthz`,
      `http-get://127.0.0.1:${lease.ports.dev.worker}/healthz`,
      `tcp:127.0.0.1:${sharedPort(lease.ports.dev)}`,
      ...(profiles.includes("connect") ? [`tcp:127.0.0.1:${lease.ports.dev.connect}`] : []),
      ...(profiles.includes("landing") ? [`tcp:127.0.0.1:${lease.ports.dev.landing}`] : []),
      ...(profiles.includes("memo") ? [`tcp:127.0.0.1:${memoPort(lease.ports.dev)}`] : []),
      ...(profiles.includes("mobile") ? [`tcp:127.0.0.1:${lease.ports.dev.mobile}`] : []),
      ...(profiles.includes("previews") ? [`tcp:127.0.0.1:${previewPort(lease.ports.dev)}`] : []),
      ...(profiles.includes("observability")
        ? [`http-get://127.0.0.1:${lease.ports.dev.jaeger}`]
        : []),
    ]),
);
