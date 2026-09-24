import { HttpClient } from "@effect/platform";
import { Effect } from "effect";
import { granolaReads } from "#services/granola/reads";
import { granolaRequests } from "#services/granola/request";
import { granolaShare } from "#services/granola/share";
import { granolaWebhooks } from "#services/granola/webhooks";

export class GranolaClient extends Effect.Service<GranolaClient>()(
  "@reintersect/effect/GranolaClient",
  {
    accessors: true,
    effect: Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const requests = granolaRequests(http);

      return {
        ...granolaReads(requests),
        ...granolaShare(http),
        ...granolaWebhooks(requests),
      } as const;
    }),
  },
) {}
