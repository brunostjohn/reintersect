import type { MutatorResult, MutatorResultDetails } from "@reintersect/database/zero";
import { captureException } from "@sentry/react-native";
import { Option } from "effect";

const failureOf = (details: Promise<MutatorResultDetails>) =>
  details.then(
    (result) =>
      result.type === "error"
        ? Option.some<unknown>(new Error(result.error.message))
        : Option.none<unknown>(),
    (error: unknown) => Option.some(error),
  );

const succeeded = (failure: Option.Option<unknown>) =>
  Option.match(failure, {
    onNone: () => true,
    onSome: (error) => {
      captureException(error);
      return false;
    },
  });

export const observeMutation = (mutate: () => MutatorResult) => {
  try {
    const { client, server } = mutate();
    const serverFailure = failureOf(server);
    const applied = failureOf(client).then(succeeded);
    const confirmed = applied.then(async (ok) => ok && succeeded(await serverFailure));
    return { applied, confirmed };
  } catch (error) {
    captureException(error);
    const failed = Promise.resolve(false);
    return { applied: failed, confirmed: failed };
  }
};
