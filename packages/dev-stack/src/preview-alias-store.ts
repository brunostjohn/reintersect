import { join } from "node:path";
import { Effect } from "effect";
import { RouteStore, resolveUserHome } from "portless";
import { previewPort } from "#identity";
import { StackConfigurationError, type StackLease, type StackRuntime } from "#types";

export const makePreviewAliasStore = (runtime: StackRuntime, lease: StackLease) => {
  const directory =
    runtime.environment.PORTLESS_STATE_DIR ??
    join(resolveUserHome({ env: runtime.environment }), ".portless");
  const store = new RouteStore(directory);
  const port = previewPort(lease.ports.dev);
  const ownedRoutes = () =>
    store.loadRoutes().filter((route) => route.pid === runtime.pid && route.port === port);

  return {
    reconcile: (hostnames: ReadonlyArray<string>) =>
      Effect.try({
        try: () => {
          const current = ownedRoutes();

          hostnames
            .filter((hostname) => !current.some((route) => route.hostname === hostname))
            .forEach((hostname) => {
              store.addRoute(hostname, port, runtime.pid, false);
            });
          current
            .filter((route) => !hostnames.includes(route.hostname))
            .forEach((route) => {
              store.removeRoute(route.hostname, runtime.pid);
            });
        },
        catch: () =>
          new StackConfigurationError({
            message:
              "Unable to reconcile owned preview aliases; another process may own a requested hostname",
          }),
      }),
    cleanup: Effect.try({
      try: () =>
        ownedRoutes().forEach((route) => {
          store.removeRoute(route.hostname, runtime.pid);
        }),
      catch: () =>
        new StackConfigurationError({ message: "Unable to remove owned preview aliases" }),
    }),
  };
};
