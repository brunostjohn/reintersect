import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { Match } from "effect";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export type SettingsPrefetchPage = "integrations" | "workspace" | "providers";

export const settingsPagePrefetchJob = (
  page: SettingsPrefetchPage,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `settings:${page}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };

    return Match.value(page).pipe(
      Match.when("integrations", () => [
        zero.preload(queries.integrations.workspaceIntegrations({}), options),
      ]),
      Match.when("workspace", () => [zero.preload(queries.orgs.current(), options)]),
      Match.when("providers", () => [
        zero.preload(queries.ai.modelProviders({}), options),
        zero.preload(queries.modelPool.shares(), options),
        zero.preload(queries.orgs.current(), options),
      ]),
      Match.exhaustive,
    );
  },
});
