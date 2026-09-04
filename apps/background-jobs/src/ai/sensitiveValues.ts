import { CurrentUser } from "@reintersect/effect/services";
import { type Context, Effect } from "effect";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";

export interface ResolveSensitiveValuesOptions {
  readonly personalAvailable: boolean;
  readonly user: Context.Tag.Service<typeof CurrentUser>;
}

export const resolveSensitiveValues = Effect.fn("ai.resolveSensitiveValues")(function* ({
  personalAvailable,
  user,
}: ResolveSensitiveValuesOptions) {
  const codingEnvironmentVariables = yield* CodingEnvironmentVariables;

  return yield* codingEnvironmentVariables.effective({}, personalAvailable).pipe(
    Effect.map((environment): ReadonlyArray<string> => environment.sensitiveValues),
    Effect.provideService(CurrentUser, user),
  );
});
