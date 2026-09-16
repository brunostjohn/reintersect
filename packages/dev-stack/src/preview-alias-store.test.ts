import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { RouteStore } from "portless";
import { createStackLease, previewPort, previewRoot } from "#identity";
import { makePreviewAliasStore } from "#preview-alias-store";

describe("preview alias ownership", () => {
  it.scoped("isolates two worktrees and removes only routes owned by this watcher", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const directory = yield* fileSystem.makeTempDirectoryScoped();
      const runtime = {
        cwd: "/tmp/preview-one",
        pid: process.pid,
        stateDirectory: directory,
        environment: { PORTLESS_STATE_DIR: directory },
      };
      const first = createStackLease({
        worktreePath: runtime.cwd,
        slot: 0,
        createdAt: 1,
        ownerPid: runtime.pid,
      });
      const second = createStackLease({
        worktreePath: "/tmp/preview-two",
        slot: 1,
        createdAt: 1,
        ownerPid: runtime.pid,
      });
      const hostname = `5173-work-team-abc123de.${previewRoot(first)}`;
      const otherHostname = `5173-work-team-abc123de.${previewRoot(second)}`;
      const aliasStore = makePreviewAliasStore(runtime, first);
      const rawStore = new RouteStore(directory);

      rawStore.addRoute(otherHostname, previewPort(second.ports.dev), process.pid);
      yield* aliasStore.reconcile([hostname]);
      expect(
        rawStore
          .loadRoutes()
          .map((route) => route.hostname)
          .sort(),
      ).toStrictEqual([hostname, otherHostname].sort());
      yield* aliasStore.reconcile([hostname]);
      expect(rawStore.loadRoutes()).toHaveLength(2);
      yield* aliasStore.cleanup;
      expect(rawStore.loadRoutes().map((route) => route.hostname)).toStrictEqual([otherHostname]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("leaves a route taken over by a different owner intact during cleanup", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const directory = yield* fileSystem.makeTempDirectoryScoped();
      const runtime = {
        cwd: "/tmp/preview-owned",
        pid: process.pid,
        stateDirectory: directory,
        environment: { PORTLESS_STATE_DIR: directory },
      };
      const lease = createStackLease({
        worktreePath: runtime.cwd,
        slot: 0,
        createdAt: 1,
        ownerPid: runtime.pid,
      });
      const hostname = `5173-work-team-abc123de.${previewRoot(lease)}`;
      const aliasStore = makePreviewAliasStore(runtime, lease);
      const rawStore = new RouteStore(directory);

      yield* aliasStore.reconcile([hostname]);
      rawStore.removeRoute(hostname, process.pid);
      rawStore.addRoute(hostname, previewPort(lease.ports.dev), 0);
      yield* aliasStore.cleanup;
      expect(rawStore.loadRoutes()[0]?.pid).toBe(0);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
