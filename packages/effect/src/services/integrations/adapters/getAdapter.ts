import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationAdapter } from "#services/integrations/adapters/adapterInterface";
import { Effect, Match, Option } from "effect";
import { IntegrationAdapterError, IntegrationAdapterNotFoundCause } from "#errors/index";
import { GithubAdapter } from "#services/integrations/adapters/github/index";
import { LinearAdapter } from "#services/integrations/adapters/linear/index";

export const getAdapter = <P extends IntegrationProvider>(provider: IntegrationProvider) =>
  Match.value(provider).pipe(
    Match.when(Match.is("Github"), () => GithubAdapter as unknown as IntegrationAdapter<P>),
    Match.when(Match.is("Linear"), () => LinearAdapter as unknown as IntegrationAdapter<P>),
    Match.option,
  );

export const resolveAdapter = <P extends IntegrationProvider>(provider: P) =>
  getAdapter<P>(provider).pipe(
    Effect.catchTags({
      NoSuchElementException: (e) =>
        Effect.fail(
          new IntegrationAdapterError({
            cause: new IntegrationAdapterNotFoundCause({ originalError: Option.some(e) }),
          }),
        ),
    }),
  );
