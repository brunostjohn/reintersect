import type { ModelDetails } from "@reintersect/effect/schema";
import type { StoryLogin, StoryRouteNeeds } from "#evals/stories/routes/types";
import type { MemorySubscriptionServices } from "#memory/types";
import type { StoryTask } from "#stories/model/routes";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Either, HashMap, Layer, Option, Order } from "effect";
import { NO_LOGIN_MESSAGE } from "#evals/stories/routes/logins";
import { resolveSubscriptionRouting } from "#evals/stories/routes/subscription";
import { storyRouteModel, storyRouteProvider, storyRouteReasoning } from "#stories/model/routes";

const TestServices = Layer.mergeAll(
  Layer.succeed(RedisClientService, {} as never),
  KeyValueStore.layerMemory,
  UserModelCredentialsTestLayer,
);

const model = (provider: ModelProvider, id: string): ModelDetails => ({
  provider,
  id,
  displayName: id,
  reasoningEfforts: ["low", "medium", "high"],
});

const CLAUDE: StoryLogin = {
  provider: ModelProvider.AnthropicClaudeCode,
  models: Either.right([
    model(ModelProvider.AnthropicClaudeCode, "claude-opus-5-5"),
    model(ModelProvider.AnthropicClaudeCode, "claude-sonnet-5-5"),
  ]),
};

const CODEX: StoryLogin = {
  provider: ModelProvider.OpenAICodex,
  models: Either.right([
    model(ModelProvider.OpenAICodex, "gpt-6.1-sol"),
    model(ModelProvider.OpenAICodex, "gpt-6-luna"),
    model(ModelProvider.OpenAICodex, "gpt-5.6-sol"),
  ]),
};

const missing = (provider: ModelProvider): StoryLogin => ({
  provider,
  models: Either.left(`${provider}: ${NO_LOGIN_MESSAGE}`),
});

const needs = (tasks: ReadonlyArray<StoryTask>, judge = false): StoryRouteNeeds => ({
  tasks,
  judge,
  candidate: Option.none(),
});

interface ResolveOptions {
  readonly logins: ReadonlyArray<StoryLogin>;
  readonly provider?: ModelProvider;
  readonly needs: StoryRouteNeeds;
}

const resolve = ({ logins, provider, needs: wanted }: ResolveOptions) =>
  Effect.map(Effect.context<MemorySubscriptionServices>(), (services) =>
    resolveSubscriptionRouting({
      logins,
      provider: Option.fromNullable(provider),
      needs: wanted,
      services,
    }),
  ).pipe(Effect.provide(TestServices));

const placed = (routing: Either.Either.Right<ReturnType<typeof resolveSubscriptionRouting>>) =>
  Array.map(Array.sort(HashMap.keys(routing.tasks), Order.string), (task) =>
    Option.match(HashMap.get(routing.tasks, task), {
      onNone: () => [task, "none"],
      onSome: ({ primary, fallback }) => [
        task,
        `${storyRouteProvider(primary)} ${storyRouteModel(primary)} ${storyRouteReasoning(primary)} fallback ${Option.isSome(fallback)}`,
      ],
    }),
  );

describe("resolveSubscriptionRouting", () => {
  it.effect("defaults to the first working login and never falls back to OpenRouter", () =>
    Effect.gen(function* () {
      const routing = Either.getOrThrow(
        yield* resolve({ logins: [CLAUDE, CODEX], needs: needs(["theme", "assign"], true) }),
      );

      expect(placed(routing)).toEqual([
        ["assign", "AnthropicClaudeCode claude-sonnet-5-5 low fallback false"],
        ["theme", "AnthropicClaudeCode claude-opus-5-5 low fallback false"],
      ]);
      expect(Option.map(routing.judge, storyRouteModel)).toStrictEqual(
        Option.some("claude-opus-5-5"),
      );
      expect(routing.notes).toEqual([]);
    }),
  );

  it.effect("moves the writer to Codex because Claude 5.5 refuses forced tool use", () =>
    Effect.gen(function* () {
      const routing = Either.getOrThrow(
        yield* resolve({ logins: [CLAUDE, CODEX], needs: needs(["write", "distill"]) }),
      );

      expect(placed(routing)).toEqual([
        ["distill", "AnthropicClaudeCode claude-opus-5-5 medium fallback false"],
        ["write", "OpenAICodex gpt-6.1-sol medium fallback false"],
      ]);
      expect(routing.notes).toHaveLength(1);
      expect(routing.notes[0]).toContain("refuses forced tool use");
    }),
  );

  it.effect("keeps every task on an explicit provider and picks its judge", () =>
    Effect.gen(function* () {
      const routing = Either.getOrThrow(
        yield* resolve({
          logins: [CLAUDE, CODEX],
          provider: ModelProvider.OpenAICodex,
          needs: needs(["write", "assign"], true),
        }),
      );

      expect(placed(routing)).toEqual([
        ["assign", "OpenAICodex gpt-6-luna low fallback false"],
        ["write", "OpenAICodex gpt-6.1-sol medium fallback false"],
      ]);
      expect(Option.map(routing.judge, storyRouteModel)).toStrictEqual(Option.some("gpt-5.6-sol"));
    }),
  );

  it.effect("skips a provider whose login is missing", () =>
    Effect.gen(function* () {
      const routing = Either.getOrThrow(
        yield* resolve({
          logins: [missing(ModelProvider.AnthropicClaudeCode), CODEX],
          needs: needs(["theme"]),
        }),
      );

      expect(placed(routing)).toEqual([["theme", "OpenAICodex gpt-6.1-sol low fallback false"]]);
    }),
  );

  it.effect("halts with the circle-agent login message when no login works", () =>
    Effect.gen(function* () {
      const none = yield* resolve({
        logins: [missing(ModelProvider.AnthropicClaudeCode), missing(ModelProvider.OpenAICodex)],
        needs: needs(["theme"]),
      });
      const pinned = yield* resolve({
        logins: [CLAUDE, missing(ModelProvider.OpenAICodex)],
        provider: ModelProvider.OpenAICodex,
        needs: needs(["theme"]),
      });

      expect(none).toStrictEqual(Either.left(NO_LOGIN_MESSAGE));
      expect(pinned).toStrictEqual(Either.left(`OpenAICodex: ${NO_LOGIN_MESSAGE}`));
    }),
  );

  it.effect("refuses the writer when only Claude 5.5 is logged in", () =>
    Effect.gen(function* () {
      const result = yield* resolve({
        logins: [CLAUDE, missing(ModelProvider.OpenAICodex)],
        needs: needs(["write"]),
      });

      expect(Either.isLeft(result)).toBe(true);
      expect(Either.getLeft(result).pipe(Option.getOrElse(() => ""))).toContain(
        "forces a tool call",
      );
    }),
  );

  it.effect("runs a bake-off candidate on the login that lists it", () =>
    Effect.gen(function* () {
      const codexWriter = Either.getOrThrow(
        yield* resolve({
          logins: [CLAUDE, CODEX],
          needs: {
            tasks: ["write"],
            judge: false,
            candidate: Option.some({ model: "gpt-6.1-sol", tasks: ["write"] }),
          },
        }),
      );
      const claudeWriter = yield* resolve({
        logins: [CLAUDE, CODEX],
        needs: {
          tasks: ["write"],
          judge: false,
          candidate: Option.some({ model: "claude-opus-5-5", tasks: ["write"] }),
        },
      });
      const unlisted = yield* resolve({
        logins: [CLAUDE, CODEX],
        needs: {
          tasks: ["theme"],
          judge: false,
          candidate: Option.some({ model: "gpt-9", tasks: ["theme"] }),
        },
      });

      expect(placed(codexWriter)).toEqual([
        ["write", "OpenAICodex gpt-6.1-sol medium fallback false"],
      ]);
      expect(Either.getLeft(claudeWriter).pipe(Option.getOrElse(() => ""))).toContain(
        "can't run the writer",
      );
      expect(Either.getLeft(unlisted).pipe(Option.getOrElse(() => ""))).toContain(
        "isn't offered by the local claude or codex login",
      );
    }),
  );
});
