import { HttpApiBuilder } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import { Effect, Layer } from "effect";
import { Api } from "#api";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { passportEligibilityFor, passportFor } from "#passport/access";
import { withPassportInfrastructureErrors } from "#passport/errors";

const getPassport = Effect.gen(function* () {
  const viewer = yield* CurrentPaid;

  return yield* passportFor(viewer);
}).pipe(withPassportInfrastructureErrors);

const getPassportEligibility = Effect.gen(function* () {
  const viewer = yield* CurrentPaid;

  return yield* passportEligibilityFor(viewer);
}).pipe(withPassportInfrastructureErrors);

export const PassportApiLive = HttpApiBuilder.group(Api, "Passport", (handlers) =>
  handlers
    .handle("getPassport", () => getPassport)
    .handle("getPassportEligibility", () => getPassportEligibility),
).pipe(Layer.provide(Layer.mergeAll(PaidMiddlewareLive, AgentMemory.DefaultWithoutDependencies)));
