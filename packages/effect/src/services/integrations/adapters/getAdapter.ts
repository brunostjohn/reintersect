import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationAdapter } from "#services/integrations/adapters/adapterInterface";
import { Match } from "effect";
import { GithubAdapter } from "#services/integrations/adapters/github/index";
import { LinearAdapter } from "#services/integrations/adapters/linear/index";

export const getAdapter = (provider: IntegrationProvider): IntegrationAdapter =>
  Match.value(provider).pipe(
    Match.when("Github", () => GithubAdapter),
    Match.when("Linear", () => LinearAdapter),
    Match.exhaustive,
  );
