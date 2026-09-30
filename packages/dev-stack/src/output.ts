import type { StackLease, StackLifecycle } from "#types";
import { Array, Order } from "effect";
import { memoPort, previewPort, sharedOrigin, sharedPort } from "#identity";

const activeLifecycle = (lifecycle: StackLifecycle | undefined) =>
  lifecycle?._tag === "Stopping" ? lifecycle.previous : lifecycle;

const sortedProfiles = (profiles: ReadonlyArray<string>) => Array.sort(profiles, Order.string);

const lifecycleProfiles = (lease: StackLease) =>
  sortedProfiles(activeLifecycle(lease.lifecycle)?.profiles ?? []);

const stackStatus = (lease: StackLease) => {
  const lifecycle = activeLifecycle(lease.lifecycle);
  if (!lifecycle) return "prepared" as const;
  if (lifecycle._tag === "Preparing") return "preparing" as const;
  if (lifecycle._tag === "TmuxClaimed" || lifecycle._tag === "TmuxStarting") {
    return "starting" as const;
  }
  if (lifecycle._tag === "TmuxExited") return "exited" as const;
  return "developing" as const;
};

const paneState = (
  lifecycle: Exclude<
    NonNullable<ReturnType<typeof activeLifecycle>>,
    { readonly _tag: "Foreground" | "TmuxClaimed" }
  >,
) => {
  if (lifecycle._tag === "TmuxExited") return "exited" as const;
  if (lifecycle._tag === "TmuxRunning") return "running" as const;
  return "starting" as const;
};

const runtimeSummary = (lease: StackLease) => {
  const lifecycle = activeLifecycle(lease.lifecycle);
  if (!lifecycle) {
    return {
      profiles: sortedProfiles([]),
      status: "prepared" as const,
    };
  }
  if (lifecycle._tag === "Foreground") {
    return {
      mode: "foreground" as const,
      profiles: sortedProfiles(lifecycle.profiles),
      status: "developing" as const,
    };
  }
  if (lifecycle._tag === "TmuxClaimed") {
    return {
      mode: "tmux" as const,
      paneState: "starting" as const,
      profiles: sortedProfiles(lifecycle.profiles),
      sessionName: lifecycle.sessionName,
      status: "starting" as const,
      windowName: lifecycle.windowName,
    };
  }
  if (lifecycle._tag === "Preparing") {
    return {
      mode: "provisioning" as const,
      profiles: sortedProfiles(lifecycle.profiles),
      status: "preparing" as const,
    };
  }

  return {
    mode: "tmux" as const,
    paneState: paneState(lifecycle),
    profiles: sortedProfiles(lifecycle.profiles),
    sessionName: lifecycle.sessionName,
    status: lifecycle._tag === "TmuxExited" ? ("exited" as const) : stackStatus(lease),
    windowName: lifecycle.windowName,
    ...(lifecycle._tag === "TmuxExited" && lifecycle.exitCode !== undefined
      ? { exitCode: lifecycle.exitCode }
      : {}),
    ...(lifecycle._tag === "TmuxExited" && lifecycle.failureBoundary !== undefined
      ? { failureBoundary: lifecycle.failureBoundary }
      : {}),
  };
};

export const stackEndpoints = (lease: StackLease) => {
  const profiles = lifecycleProfiles(lease);
  const ports = lease.ports.dev;

  return {
    browser: { ...lease.urls, shared: sharedOrigin(lease) },
    local: {
      backend: `http://127.0.0.1:${ports.backend}`,
      connect: profiles.includes("connect") ? `http://127.0.0.1:${ports.connect}` : null,
      dashboard: `http://127.0.0.1:${ports.dashboard}`,
      jaeger: profiles.includes("observability") ? `http://127.0.0.1:${ports.jaeger}` : null,
      landing: profiles.includes("landing") ? `http://127.0.0.1:${ports.landing}` : null,
      meilisearch: `http://127.0.0.1:${ports.meilisearch}`,
      memo: profiles.includes("memo") ? `http://127.0.0.1:${memoPort(ports)}` : null,
      mobile: profiles.includes("mobile") ? `http://127.0.0.1:${ports.mobile}` : null,
      postgres: `127.0.0.1:${ports.postgres}`,
      previews: profiles.includes("previews") ? `http://127.0.0.1:${previewPort(ports)}` : null,
      redis: `redis://127.0.0.1:${ports.redis}`,
      shared: `http://127.0.0.1:${sharedPort(ports)}`,
      toxiproxy: `http://127.0.0.1:${ports.toxiproxy}`,
      worker: `http://127.0.0.1:${ports.worker}`,
      zero: `http://127.0.0.1:${ports.zero}`,
    },
  };
};

export const stackSummary = (lease: StackLease) => ({
  status: stackStatus(lease),
  worktreePath: lease.worktreePath,
  slug: lease.slug,
  slot: lease.slot,
  projectName: lease.projectName,
  e2eProjectName: lease.e2eProjectName,
  urls: lease.urls,
  endpoints: stackEndpoints(lease),
  ports: lease.ports,
  runtime: runtimeSummary(lease),
});

export const stackLogSummary = (lease: StackLease, output: string) => ({
  lineCount: output.split("\n").filter(Boolean).length,
  slug: lease.slug,
});
