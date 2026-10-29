import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { Context } from "effect";
import type { SubscriptionModelRoute } from "#ai/subscription/types";
import type { StoryModelRole } from "#evals/stories/models";
import type {
  StoryEvalRouting,
  StoryListedLogin,
  StoryLogin,
  StoryRouteNeeds,
  StoryStageCandidate,
} from "#evals/stories/routes/types";
import type { MemorySubscriptionServices } from "#memory/types";
import type { StoryTask } from "#stories/model/routes";
import { Array, Effect, Either, HashMap, Option, pipe } from "effect";
import { STORY_JUDGE_REASONING, STORY_SUBSCRIPTION_MODELS } from "#evals/stories/models";
import {
  findListedModel,
  forcesToolCalls,
  listedLogins,
  listStoryLogins,
  NO_LOGIN_MESSAGE,
  needsForcedToolCalls,
  roleModel,
  STORY_EVAL_OWNER,
  storyReasoningEffort,
  taskRole,
} from "#evals/stories/routes/logins";
import { StoriesEvalRouteError } from "#evals/stories/routes/types";
import { DEFAULT_STORY_ROUTES } from "#stories/model/routes";

const MODELS_HINT = "`pnpm evals stories models` lists what each login offers";

interface Placement {
  readonly login: StoryListedLogin;
  readonly model: ModelDetails;
  readonly note: Option.Option<string>;
}

interface PlaceOptions {
  readonly task: StoryTask;
  readonly primary: StoryListedLogin;
  readonly others: ReadonlyArray<StoryListedLogin>;
}

const defaultLogin = (logins: ReadonlyArray<StoryLogin>, provider: Option.Option<ModelProvider>) =>
  Option.match(provider, {
    onNone: () => Either.fromOption(Array.head(listedLogins(logins)), () => NO_LOGIN_MESSAGE),
    onSome: (wanted) =>
      pipe(
        Array.findFirst(logins, (login) => login.provider === wanted),
        Either.fromOption(() => `${wanted}: ${NO_LOGIN_MESSAGE}`),
        Either.flatMap(({ models }) =>
          Either.map(models, (listed): StoryListedLogin => ({ provider: wanted, models: listed })),
        ),
      ),
  });

const roleMissing = (login: StoryListedLogin, role: StoryModelRole) =>
  `${login.provider} lists none of ${Array.join(STORY_SUBSCRIPTION_MODELS[login.provider][role], ", ")} for the ${role} role; ${MODELS_HINT}`;

const writerRefusal = (modelId: string) =>
  `${modelId} can't run the writer: Anthropic rejects forced tool use on it, and the writer forces its terminal tool. Pick a Codex model, or a Claude model that accepts forced tool use`;

const placeCandidate = ({ task, primary, others }: PlaceOptions, modelId: string) =>
  pipe(
    Array.findFirst([primary, ...others], (login) =>
      Option.map(findListedModel(login.models, modelId), (model) => ({ login, model })),
    ),
    Either.fromOption(
      () => `${modelId} isn't offered by the local claude or codex login; ${MODELS_HINT}`,
    ),
    Either.filterOrLeft(
      ({ login, model }) => !needsForcedToolCalls(task) || forcesToolCalls(login.provider, model),
      () => writerRefusal(modelId),
    ),
    Either.map(({ login, model }): Placement => ({ login, model, note: Option.none() })),
  );

const rerouteForcedToolCalls = ({ task, others }: PlaceOptions, refused: ModelDetails) =>
  pipe(
    Array.findFirst(others, (login) =>
      Option.filter(
        Option.map(roleModel(login, taskRole(task)), (model) => ({ login, model })),
        ({ model }) => forcesToolCalls(login.provider, model),
      ),
    ),
    Either.fromOption(
      () =>
        `the ${task} task forces a tool call, which ${refused.id} refuses (Anthropic rejects forced tool use on it), and no other local login offers a model that accepts it: run \`codex\` once on this machine, or pass --provider=OpenAICodex`,
    ),
    Either.map(
      ({ login, model }): Placement => ({
        login,
        model,
        note: Option.some(
          `${task} runs on ${login.provider} ${model.id}: ${refused.id} refuses forced tool use, and the writer forces its terminal tool`,
        ),
      }),
    ),
  );

const placeDefault = (options: PlaceOptions) => {
  const role = taskRole(options.task);

  return pipe(
    roleModel(options.primary, role),
    Either.fromOption(() => roleMissing(options.primary, role)),
    Either.flatMap((model) =>
      !needsForcedToolCalls(options.task) || forcesToolCalls(options.primary.provider, model)
        ? Either.right<Placement>({ login: options.primary, model, note: Option.none() })
        : rerouteForcedToolCalls(options, model),
    ),
  );
};

const placeTask = (options: PlaceOptions, candidate: Option.Option<StoryStageCandidate>) =>
  Option.match(
    Option.filter(candidate, ({ tasks }) => Array.contains(tasks, options.task)),
    {
      onNone: () => placeDefault(options),
      onSome: ({ model }) => placeCandidate(options, model),
    },
  );

const placeJudge = (primary: StoryListedLogin) =>
  pipe(
    roleModel(primary, "judge"),
    Either.fromOption(() => roleMissing(primary, "judge")),
    Either.map((model): Placement => ({ login: primary, model, note: Option.none() })),
  );

interface SubscriptionRouteOptions {
  readonly placement: Placement;
  readonly reasoning: ReasoningEffort;
  readonly services: Context.Context<MemorySubscriptionServices>;
}

const subscriptionRoute = ({ placement, reasoning, services }: SubscriptionRouteOptions) =>
  ({
    kind: "subscription",
    model: placement.model,
    modelProvider: placement.login.provider,
    reasoningEffort: storyReasoningEffort(placement.model, reasoning),
    services,
    owner: STORY_EVAL_OWNER,
    accountId: Option.none(),
  }) satisfies SubscriptionModelRoute;

export interface ResolveSubscriptionRoutingOptions {
  readonly logins: ReadonlyArray<StoryLogin>;
  readonly provider: Option.Option<ModelProvider>;
  readonly needs: StoryRouteNeeds;
  readonly services: Context.Context<MemorySubscriptionServices>;
}

export const resolveSubscriptionRouting = ({
  logins,
  provider,
  needs,
  services,
}: ResolveSubscriptionRoutingOptions) =>
  Either.flatMap(defaultLogin(logins, provider), (primary) => {
    const others = Array.filter(
      listedLogins(logins),
      (login) => login.provider !== primary.provider,
    );
    const placed = Either.all(
      Array.map(needs.tasks, (task) =>
        Either.map(placeTask({ task, primary, others }, needs.candidate), (placement) => ({
          task,
          placement,
        })),
      ),
    );
    const judge = needs.judge
      ? Either.map(placeJudge(primary), Option.some)
      : Either.right(Option.none<Placement>());

    return Either.zipWith(
      placed,
      judge,
      (tasks, judgePlacement): StoryEvalRouting => ({
        tasks: HashMap.fromIterable(
          Array.map(
            tasks,
            ({ task, placement }) =>
              [
                task,
                {
                  primary: subscriptionRoute({
                    placement,
                    reasoning: DEFAULT_STORY_ROUTES[task].primary.reasoning,
                    services,
                  }),
                  fallback: Option.none(),
                },
              ] as const,
          ),
        ),
        judge: Option.map(judgePlacement, (placement) =>
          subscriptionRoute({ placement, reasoning: STORY_JUDGE_REASONING, services }),
        ),
        notes: Array.getSomes(Array.map(tasks, ({ placement }) => placement.note)),
      }),
    );
  });

export interface SubscriptionRoutingOptions {
  readonly provider: Option.Option<ModelProvider>;
  readonly needs: StoryRouteNeeds;
}

export const subscriptionRouting = Effect.fn("evals.stories.routes.subscription")(function* ({
  provider,
  needs,
}: SubscriptionRoutingOptions) {
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const logins = yield* listStoryLogins;

  return yield* Either.mapLeft(
    resolveSubscriptionRouting({ logins, provider, needs, services }),
    (message) => new StoriesEvalRouteError({ message }),
  );
});
