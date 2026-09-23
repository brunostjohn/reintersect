import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";
import { CodexAdapter } from "#services/userModelCredentials/adapters/codex/adapter";
import { CODEX_CLIENT_VERSION } from "#services/userModelCredentials/adapters/codex/constants";

const SPECIFICS: SpecificsWithoutDBAKeys<"OpenAICodex"> = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  idToken: null,
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: "acct-1",
  email: "someone@example.com",
  scope: null,
  tokenType: "Bearer",
};

const listedModel = (overrides: Record<string, unknown>) => ({
  supported_in_api: true,
  visibility: "list",
  input_modalities: ["text", "image"],
  supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }],
  ...overrides,
});

const MODELS_BODY = {
  models: [
    listedModel({
      slug: "gpt-5.4",
      display_name: "GPT-5.4",
      priority: 16,
      context_window: 272_000,
    }),
    listedModel({
      slug: "gpt-5.6-sol",
      display_name: "GPT-5.6-Sol",
      priority: 1,
      supported_reasoning_levels: [{ effort: "high" }, { effort: "max" }, { effort: "ultra" }],
      default_reasoning_level: "ultra",
      supports_reasoning_summary_parameter: false,
      support_verbosity: false,
    }),
    listedModel({
      slug: "gpt-5.6-sol-wm",
      display_name: "GPT-5.6-Sol-WM",
      priority: 1,
      visibility: "hide",
      supported_in_api: false,
    }),
    listedModel({
      slug: "gpt-5.6-terra",
      display_name: "GPT-5.6-Terra",
      priority: 2,
      supported_in_api: false,
      default_reasoning_level: "high",
    }),
    listedModel({ slug: "codex-auto-review", priority: 43, visibility: "hide" }),
  ],
};

const respondWithModels = () =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(MODELS_BODY), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );

const listModels = CodexAdapter.listModels(SPECIFICS).pipe(Effect.provide(FetchHttpClient.layer));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CodexAdapter.listModels", () => {
  it.effect("asks the models endpoint for the pinned client version", () =>
    Effect.gen(function* () {
      const fetchSpy = respondWithModels();

      yield* listModels;

      const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];

      expect(url.searchParams.get("client_version")).toBe(CODEX_CLIENT_VERSION);
      expect(init.headers).toMatchObject({
        authorization: "Bearer access-1",
        "chatgpt-account-id": "acct-1",
        originator: "codex_cli_rs",
        version: CODEX_CLIENT_VERSION,
      });
    }),
  );

  it.effect("keeps every listed model, including ones the api does not serve", () =>
    Effect.gen(function* () {
      respondWithModels();

      const models = yield* listModels;

      expect(models.map((listed) => listed.id)).toStrictEqual([
        "gpt-5.6-sol",
        "gpt-5.6-terra",
        "gpt-5.4",
      ]);
    }),
  );

  it.effect("carries the catalog capabilities the transport gates on", () =>
    Effect.gen(function* () {
      respondWithModels();

      const [sol, terra] = yield* listModels;

      expect(sol).toMatchObject({
        supportsReasoningSummary: false,
        supportsVerbosity: false,
      });
      expect(sol).not.toHaveProperty("defaultReasoningEffort", "ultra");
      expect(sol?.defaultReasoningEffort).toBeUndefined();
      expect(terra).toMatchObject({ defaultReasoningEffort: "high" });
      expect(terra?.supportsReasoningSummary).toBeUndefined();
    }),
  );

  it.effect("orders models by ascending priority", () =>
    Effect.gen(function* () {
      respondWithModels();

      const [first] = yield* listModels;

      expect(first?.id).toBe("gpt-5.6-sol");
      expect(first?.displayName).toBe("GPT-5.6-Sol");
    }),
  );

  it.effect("drops reasoning efforts the schema does not know", () =>
    Effect.gen(function* () {
      respondWithModels();

      const models = yield* listModels;

      expect(models[0]?.reasoningEfforts).toStrictEqual(["high", "max"]);
    }),
  );
});

describe("CodexAdapter.refreshTokenIfExpired", () => {
  const expired = { ...SPECIFICS, expiresAt: null, idToken: "id-1" };
  const respondWithTokens = (body: Record<string, unknown>) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  const refresh = CodexAdapter.refreshTokenIfExpired(expired).pipe(
    Effect.provide(FetchHttpClient.layer),
  );

  it.effect("keeps the stored refresh and id tokens when the response omits them", () =>
    Effect.gen(function* () {
      respondWithTokens({ access_token: "access-2", expires_in: 3600 });

      const result = yield* refresh;

      expect(result.refreshed).toBe(true);
      expect(result.specifics).toMatchObject({
        accessToken: "access-2",
        refreshToken: "refresh-1",
        idToken: "id-1",
      });
    }),
  );

  it.effect("rotates every token the response carries", () =>
    Effect.gen(function* () {
      respondWithTokens({
        access_token: "access-2",
        refresh_token: "refresh-2",
        id_token: "id-2",
        expires_in: 3600,
      });

      const result = yield* refresh;

      expect(result.specifics).toMatchObject({
        accessToken: "access-2",
        refreshToken: "refresh-2",
        idToken: "id-2",
      });
    }),
  );
});
