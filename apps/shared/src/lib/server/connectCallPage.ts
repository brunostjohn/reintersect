import { Config, Effect, Option } from "effect";
import { sharedApolloOrigin } from "./deployment";
import { runShared } from "./runtime";

const connectCallPage = Effect.fn("shared.connect.callPage")(function* () {
  const imagesOrigin = yield* Effect.orDie(Config.option(sharedApolloOrigin));

  return { imagesOrigin: Option.getOrNull(imagesOrigin) };
});

export const loadConnectCallPage = () => runShared(connectCallPage());
