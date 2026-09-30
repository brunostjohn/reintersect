import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { Effect } from "effect";
import { Api } from "#api";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { CurrentPaid } from "#middleware/index";
import { settledFor } from "#searchAnswer/settled";

const nothingSettled = HttpServerResponse.empty({ status: 204 });

export const searchSettledHandler = HttpApiBuilder.handler(
  Api,
  "Search",
  "searchSettled",
  Effect.fn("search.settled")(
    function* ({ payload: { query } }) {
      const { member, org, user } = yield* CurrentPaid;

      const extrasEnabled = yield* memoryExtrasEnabled({ org, user });

      if (!extrasEnabled) return nothingSettled;

      const settled = yield* settledFor({ query, member, org, user });

      if (settled.decisions.length === 0 && settled.owners.length === 0) return nothingSettled;

      return settled;
    },
    (effect) =>
      effect.pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("The settled rows could not be gathered", error).pipe(
            Effect.as(nothingSettled),
          ),
        ),
      ),
  ),
);
