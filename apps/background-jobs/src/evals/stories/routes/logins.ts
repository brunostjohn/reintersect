import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { StoryModelRole } from "#evals/stories/models";
import type { StoryListedLogin, StoryLogin } from "#evals/stories/routes/types";
import type { StoryTask } from "#stories/model/routes";
import { honoursRequiredToolChoice } from "@reintersect/effect/ai";
import { CredentialOwner, UserModelCredentials } from "@reintersect/effect/services";
import { Array, Effect, Either } from "effect";
import { STORY_SUBSCRIPTION_MODELS } from "#evals/stories/models";
import { listedAs, MEMORY_SUBSCRIPTION_PROVIDER_ORDER } from "#memory/subscriptionModel";

export const STORY_EVAL_USER_ID = "local-eval";

export const STORY_EVAL_OWNER = CredentialOwner.User({ userId: STORY_EVAL_USER_ID });

export const NO_LOGIN_MESSAGE =
  "no local claude or codex login answered with a usable model: run `claude` or `codex` once on this machine, then rerun";

export const FORCED_TOOL_TASKS: ReadonlyArray<StoryTask> = ["write"];

export const listStoryLogins = Effect.forEach(MEMORY_SUBSCRIPTION_PROVIDER_ORDER, (provider) =>
  UserModelCredentials.listUserModels({ provider, owner: STORY_EVAL_OWNER }).pipe(
    Effect.map(({ models }): StoryLogin => ({ provider, models: Either.right(models) })),
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        Effect.succeed<StoryLogin>({
          provider,
          models: Either.left(`${provider}: ${NO_LOGIN_MESSAGE}`),
        }),
      GenericError: ({ message }) =>
        Effect.succeed<StoryLogin>({
          provider,
          models: Either.left(`${provider} models could not be listed: ${message}`),
        }),
    }),
  ),
);

export const listedLogins = (logins: ReadonlyArray<StoryLogin>) =>
  Array.filterMap(logins, ({ provider, models }) =>
    Either.getRight(
      Either.map(models, (listed): StoryListedLogin => ({ provider, models: listed })),
    ),
  );

export const findListedModel = (models: ReadonlyArray<ModelDetails>, modelId: string) =>
  Array.findFirst(models, listedAs(modelId));

export const roleModel = ({ provider, models }: StoryListedLogin, role: StoryModelRole) =>
  Array.findFirst(STORY_SUBSCRIPTION_MODELS[provider][role], (modelId) =>
    findListedModel(models, modelId),
  );

export const taskRole = (task: StoryTask): StoryModelRole =>
  task === "assign" ? "light" : "frontier";

export const forcesToolCalls = (provider: ModelProvider, model: ModelDetails) =>
  honoursRequiredToolChoice({ modelProvider: provider, modelId: model.id });

export const needsForcedToolCalls = (task: StoryTask) => Array.contains(FORCED_TOOL_TASKS, task);

export const storyReasoningEffort = (model: ModelDetails, preferred: ReasoningEffort) =>
  Array.contains(model.reasoningEfforts ?? [], preferred)
    ? preferred
    : model.defaultReasoningEffort;
