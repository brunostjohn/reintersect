import type { PrismaService } from "@reintersect/database";
import type { ReintersectSearch } from "#services/reintersectSearch/service";
import type { DirectMessagePair, DirectMessageReachValue } from "#services/reintersectSearch/types";
import type { DmReachTurnFacts } from "./types.ts";
import { Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { SearchReintersect, SearchReintersectLive } from "#ai/tools/searchReintersect";
import {
  DirectMessageReach,
  DirectMessageReadUnrecordedError,
} from "#services/reintersectSearch/types";
import { recordDmReads } from "./ledger.ts";

const INCLUDE_DIRECT_MESSAGES_DESCRIPTION =
  "Set true only when the question is about something said privately, to also search the direct conversations of the member who asked. Leave it out otherwise. If you use a direct message from a conversation with someone who hasn't joined this circle, your whole reply goes privately to the member who asked. Read around a directMessage result with ReadMyDirectMessages, passing its id as before.";

const UNRECORDED_MESSAGE = "The direct messages that matched could not be recorded for this turn.";

export const DmReachSearchReintersect = SearchReintersect.setParameters({
  ...SearchReintersect.parametersSchema.fields,
  includeDirectMessages: Schema.Boolean.pipe(
    Schema.annotations({ description: INCLUDE_DIRECT_MESSAGES_DESCRIPTION }),
    Schema.optional,
  ),
});

const DmReachSearchToolkit = Toolkit.make(DmReachSearchReintersect);

export const makeDmReachSearch = Effect.fn("circleAgent.dmReach.makeSearch")(function* (
  facts: DmReachTurnFacts,
) {
  const runtime = yield* Effect.runtime<ReintersectSearch>();
  const services = yield* Effect.context<PrismaService>();

  const reach = {
    askerMemberId: facts.asker.memberId,
    recordPairs: (pairs: ReadonlyArray<DirectMessagePair>) =>
      recordDmReads({ turnId: facts.turnId, toolName: DmReachSearchReintersect.name, pairs }).pipe(
        Effect.tapError((cause) =>
          Effect.logWarning("Could not record direct messages a search returned", {
            turnId: facts.turnId,
            cause,
          }),
        ),
        Effect.mapError(
          () => new DirectMessageReadUnrecordedError({ message: UNRECORDED_MESSAGE }),
        ),
        Effect.provide(services),
      ),
  } satisfies DirectMessageReachValue;

  return yield* effectToolkitToAiSdkToolset({
    toolkit: DmReachSearchToolkit,
    runtime,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(CurrentUser, facts.asker),
        Effect.provideService(ToolAudience, facts.audience),
        Effect.provideService(DirectMessageReach, reach),
      ),
  }).pipe(
    Effect.provide(
      DmReachSearchToolkit.toLayer(
        Effect.succeed({
          SearchReintersect: SearchReintersectLive,
        } satisfies Toolkit.HandlersFrom<(typeof DmReachSearchToolkit)["tools"]>),
      ),
    ),
  );
});
