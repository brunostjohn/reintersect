import type { HttpClient, HttpClientRequest } from "@effect/platform";
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Layer } from "effect";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";
import {
  GithubRepositoriesAppNotConfiguredError,
  GithubRepositoriesAppNotInstalledError,
  GithubRepositoriesAppPermissionMissingError,
  GithubRepositoriesAppRequestError,
  GithubRepositoryNameTakenError,
} from "./errors";
import { GithubRepositoriesApp } from "./service";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

const CONFIG = ConfigProvider.fromMap(
  new Map([
    ["GITHUB_REPOSITORIES_APP_ID", "777"],
    ["GITHUB_REPOSITORIES_APP_SLUG", "reintersect-repositories"],
    [
      "GITHUB_REPOSITORIES_APP_PRIVATE_KEY",
      Buffer.from(privateKey.export({ type: "pkcs1", format: "pem" }).toString()).toString(
        "base64",
      ),
    ],
  ]),
);

const API = "https://api.github.com";

const FULL_PERMISSIONS = {
  administration: "write",
  contents: "write",
  workflows: "write",
  actions_variables: "write",
  metadata: "read",
};

const installation = (overrides: Record<string, unknown> = {}) => ({
  id: 4242,
  account: { login: "acme", type: "Organization" },
  repository_selection: "all",
  permissions: FULL_PERMISSIONS,
  suspended_at: null,
  ...overrides,
});

const TOKEN = { token: "ghs_repositories", expires_at: "2026-10-17T10:30:00Z" };

type Route = (request: HttpClientRequest.HttpClientRequest) => Response | undefined;

const routed = (sent: Array<RecordedHttpRequest>, routes: ReadonlyArray<Route>) =>
  recordingHttpClient({
    sent,
    reply: (request) =>
      routes.reduce<Response | undefined>((found, route) => found ?? route(request), undefined) ??
      new Response(null, { status: 500 }),
  });

const at =
  (method: string, url: string, response: () => Response): Route =>
  (request) =>
    request.method === method && request.url === url ? response() : undefined;

const withApp = <A, E>(
  effect: Effect.Effect<A, E, GithubRepositoriesApp>,
  client: Layer.Layer<HttpClient.HttpClient>,
  config = CONFIG,
) =>
  effect.pipe(
    Effect.provide(GithubRepositoriesApp.DefaultWithoutDependencies.pipe(Layer.provide(client))),
    Effect.withConfigProvider(config),
  );

describe("GithubRepositoriesApp.installationFor", () => {
  it.effect("finds the organization's installation with every permission it needs", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        const found = yield* app.installationFor("acme");

        expect(found).toStrictEqual({
          installationId: "4242",
          owner: "acme",
          ownerType: "Organization",
          repositorySelection: "all",
          permissions: FULL_PERMISSIONS,
        });
        expect(sent[0]?.authorization?.startsWith("Bearer ")).toBe(true);
      }),
      routed(sent, [
        at("GET", `${API}/orgs/acme/installation`, () => jsonResponse(installation())),
      ]),
    );
  });

  it.effect("answers not installed when GitHub has no installation for the organization", () =>
    withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        const exit = yield* Effect.exit(app.installationFor("acme"));

        expect(exit).toStrictEqual(
          Exit.fail(
            new GithubRepositoriesAppNotInstalledError({
              owner: "acme",
              message: "The Reintersect Repositories app is not installed on acme",
            }),
          ),
        );
      }),
      routed([], [at("GET", `${API}/orgs/acme/installation`, () => jsonResponse({}, 404))]),
    ),
  );

  it.effect("names every permission the installation is missing", () =>
    withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        const exit = yield* Effect.exit(app.installationFor("acme"));

        expect(exit).toStrictEqual(
          Exit.fail(
            new GithubRepositoriesAppPermissionMissingError({
              owner: "acme",
              missing: ["workflows", "actions_variables"],
              message:
                "The Reintersect Repositories app on acme lacks workflows, actions_variables",
            }),
          ),
        );
      }),
      routed(
        [],
        [
          at("GET", `${API}/orgs/acme/installation`, () =>
            jsonResponse(
              installation({
                permissions: { administration: "write", contents: "write", metadata: "read" },
              }),
            ),
          ),
        ],
      ),
    ),
  );

  it.effect("fails as not configured without the app's credentials", () =>
    withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        const exit = yield* Effect.exit(app.installationFor("acme"));

        expect(exit).toStrictEqual(
          Exit.fail(
            new GithubRepositoriesAppNotConfiguredError({
              message: "The Reintersect Repositories GitHub App is not configured",
            }),
          ),
        );
      }),
      routed([], []),
      ConfigProvider.fromMap(new Map()),
    ),
  );
});

describe("GithubRepositoriesApp.createRepository", () => {
  const tokenRoute = at("POST", `${API}/app/installations/4242/access_tokens`, () =>
    jsonResponse(TOKEN, 201),
  );
  const revokeRoute = at(
    "DELETE",
    `${API}/installation/token`,
    () => new Response(null, { status: 204 }),
  );

  it.effect("creates an empty private repository with a one-shot token it revokes", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        const created = yield* app.createRepository({
          installationId: "4242",
          owner: "acme",
          name: "oncall-handover",
        });

        expect(created).toStrictEqual({
          repositoryId: "99",
          owner: "acme",
          name: "oncall-handover",
          fullName: "acme/oncall-handover",
          defaultBranch: "main",
          htmlUrl: "https://github.com/acme/oncall-handover",
        });
        expect(sent.map(({ method, url }) => `${method} ${url}`)).toStrictEqual([
          `POST ${API}/app/installations/4242/access_tokens`,
          `POST ${API}/orgs/acme/repos`,
          `DELETE ${API}/installation/token`,
        ]);
        expect(sent[0]?.body).toStrictEqual({ permissions: { administration: "write" } });
        expect(sent[1]?.body).toMatchObject({
          name: "oncall-handover",
          private: true,
          auto_init: false,
        });
        expect(sent[1]?.authorization).toBe("Bearer ghs_repositories");
      }),
      routed(sent, [
        tokenRoute,
        revokeRoute,
        at("POST", `${API}/orgs/acme/repos`, () =>
          jsonResponse(
            {
              id: 99,
              name: "oncall-handover",
              full_name: "acme/oncall-handover",
              default_branch: "main",
              html_url: "https://github.com/acme/oncall-handover",
              owner: { login: "acme" },
            },
            201,
          ),
        ),
      ]),
    );
  });

  it.effect("reports a taken name and still revokes the token", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        const exit = yield* Effect.exit(
          app.createRepository({ installationId: "4242", owner: "acme", name: "taken" }),
        );

        expect(exit).toStrictEqual(
          Exit.fail(
            new GithubRepositoryNameTakenError({
              owner: "acme",
              name: "taken",
              message: "acme already has a repository named taken",
            }),
          ),
        );
        expect(sent.at(-1)?.method).toBe("DELETE");
      }),
      routed(sent, [
        tokenRoute,
        revokeRoute,
        at("POST", `${API}/orgs/acme/repos`, () =>
          jsonResponse(
            {
              message: "Repository creation failed.",
              errors: [{ resource: "Repository", code: "custom", field: "name" }],
            },
            422,
          ),
        ),
      ]),
    );
  });

  it.effect("updates the repository variable when it already exists", () => {
    const sent: Array<RecordedHttpRequest> = [];
    const variables = `${API}/repos/acme/oncall-handover/actions/variables`;

    return withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        yield* app.setRepositoryVariable({
          installationId: "4242",
          repositoryId: "99",
          owner: "acme",
          name: "oncall-handover",
          variable: "REINTERSECT_APP_ID",
          value: "app_1",
        });

        expect(sent.map(({ method, url }) => `${method} ${url}`)).toStrictEqual([
          `POST ${API}/app/installations/4242/access_tokens`,
          `POST ${variables}`,
          `PATCH ${variables}/REINTERSECT_APP_ID`,
          `DELETE ${API}/installation/token`,
        ]);
        expect(sent[0]?.body).toStrictEqual({
          permissions: { actions_variables: "write" },
          repository_ids: [99],
        });
        expect(sent[2]?.body).toStrictEqual({ name: "REINTERSECT_APP_ID", value: "app_1" });
      }),
      routed(sent, [
        tokenRoute,
        revokeRoute,
        at("POST", variables, () => jsonResponse({ message: "Already exists" }, 409)),
        at("PATCH", `${variables}/REINTERSECT_APP_ID`, () => new Response(null, { status: 204 })),
      ]),
    );
  });
});

describe("GithubRepositoriesApp.repositoryExists", () => {
  const repository = `${API}/repos/acme/oncall-handover`;
  const tokenRoute = at("POST", `${API}/app/installations/4242/access_tokens`, () =>
    jsonResponse(TOKEN, 201),
  );
  const revokeRoute = at(
    "DELETE",
    `${API}/installation/token`,
    () => new Response(null, { status: 204 }),
  );
  const reference = { installationId: "4242", owner: "acme", name: "oncall-handover" };

  it.effect("reads the repository with a metadata token it revokes", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        expect(yield* app.repositoryExists(reference)).toBe(true);
        expect(sent.map(({ method, url }) => `${method} ${url}`)).toStrictEqual([
          `POST ${API}/app/installations/4242/access_tokens`,
          `GET ${repository}`,
          `DELETE ${API}/installation/token`,
        ]);
        expect(sent[0]?.body).toStrictEqual({ permissions: { metadata: "read" } });
        expect(sent[1]?.authorization).toBe("Bearer ghs_repositories");
      }),
      routed(sent, [
        tokenRoute,
        revokeRoute,
        at("GET", repository, () => jsonResponse({ id: 99, name: "oncall-handover" })),
      ]),
    );
  });

  it.effect("answers false when GitHub has no repository by that name", () =>
    withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        expect(yield* app.repositoryExists(reference)).toBe(false);
      }),
      routed(
        [],
        [
          tokenRoute,
          revokeRoute,
          at("GET", repository, () => jsonResponse({ message: "Not Found" }, 404)),
        ],
      ),
    ),
  );

  it.effect("fails with the request error for any other answer", () =>
    withApp(
      Effect.gen(function* () {
        const app = yield* GithubRepositoriesApp;

        const exit = yield* Effect.exit(app.repositoryExists(reference));

        expect(exit).toStrictEqual(
          Exit.fail(
            new GithubRepositoriesAppRequestError({
              operation: "repositoryExists",
              status: 403,
              retryable: false,
              message: "GitHub answered 403 to repositoryExists",
            }),
          ),
        );
      }),
      routed(
        [],
        [
          tokenRoute,
          revokeRoute,
          at("GET", repository, () => jsonResponse({ message: "Forbidden" }, 403)),
        ],
      ),
    ),
  );
});
