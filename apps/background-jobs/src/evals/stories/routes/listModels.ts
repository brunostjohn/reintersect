import type { ModelDetails } from "@reintersect/effect/schema";
import type { StoryListedLogin, StoryLogin } from "#evals/stories/routes/types";
import { Array, Console, Effect, Either, Option } from "effect";
import { STORY_MODEL_ROLES, verifyStoryEvalModels } from "#evals/stories/models";
import {
  forcesToolCalls,
  listedLogins,
  listStoryLogins,
  NO_LOGIN_MESSAGE,
  roleModel,
} from "#evals/stories/routes/logins";
import { StoriesEvalRouteError } from "#evals/stories/routes/types";

const modelLine = (login: StoryListedLogin, model: ModelDetails) =>
  `    ${model.id}: efforts ${Array.join(model.reasoningEfforts ?? ["default"], ",")}, forced tool use ${forcesToolCalls(login.provider, model) ? "yes" : "no"}`;

const rolesLine = (login: StoryListedLogin) =>
  `    roles: ${Array.join(
    Array.map(
      STORY_MODEL_ROLES,
      (role) =>
        `${role} ${Option.match(roleModel(login, role), { onNone: () => "none listed", onSome: ({ id }) => id })}`,
    ),
    ", ",
  )}`;

const loginLines = ({ provider, models }: StoryLogin) =>
  Either.match(models, {
    onLeft: (reason) => [`  ${reason}`],
    onRight: (listed) => {
      const login = { provider, models: listed };

      return [
        `  ${provider}: ${listed.length} models`,
        ...Array.map(listed, (model) => modelLine(login, model)),
        rolesLine(login),
      ];
    },
  });

export const listStoryEvalModels = Effect.fn("evals.stories.models.list")(function* (
  catalogPath: Option.Option<string>,
) {
  const logins = yield* listStoryLogins;

  yield* Console.log(
    Array.join(
      [
        "stories models, local logins for the default subscription route (no completion calls):",
        ...Array.flatMap(logins, loginLines),
        "  the writer forces its terminal tool, so it runs only on a model with forced tool use yes",
      ],
      "\n",
    ),
  );

  const checks = yield* verifyStoryEvalModels(catalogPath);

  if (Array.isEmptyReadonlyArray(listedLogins(logins))) {
    return yield* new StoriesEvalRouteError({ message: NO_LOGIN_MESSAGE });
  }

  return { logins: listedLogins(logins), checks };
});
