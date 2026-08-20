import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Effect } from "effect";
import { GithubInstallationsSchema } from "#schema/integrations";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";

export const readGithubInstallationIds = Effect.fn("integrations.github.readInstallationIds")(
  function* (accessToken: string) {
    const client = yield* HttpClient.HttpClient;

    const request = HttpClientRequest.get(`${GITHUB_API_BASE}/user/installations`).pipe(
      HttpClientRequest.setHeaders({
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      }),
    );

    return yield* client.execute(request).pipe(
      Effect.andThen(HttpClientResponse.schemaBodyJson(GithubInstallationsSchema)),
      Effect.map(({ installations }) => Array.map(installations, ({ id }) => String(id))),
    );
  },
);
