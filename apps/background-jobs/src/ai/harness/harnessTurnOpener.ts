import type { OpenHarnessTurnOptions } from "./types";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Effect } from "effect";
import { FixtureHarnessAdaptersLive } from "./fixtureHarness";
import { openFixtureHarnessTurn } from "./harnessFixtureTurn";
import { leasedSandboxFileReader, readNoSandboxFile } from "./harnessSandboxFiles";
import { openHarnessTurn } from "./harnessTurn";

export const openSelectedHarnessTurn = (options: OpenHarnessTurnOptions) =>
  Effect.if(
    UserModelCredentials.agentFixtureModelsEnabled.pipe(
      Effect.map(
        (enabled) => enabled && UserModelCredentials.isListedFixtureModel(options.modelId),
      ),
    ),
    {
      onTrue: () =>
        openFixtureHarnessTurn(options).pipe(
          Effect.map((turn) => ({ turn, readSandboxFile: readNoSandboxFile })),
          Effect.provide(FixtureHarnessAdaptersLive),
        ),
      onFalse: () =>
        Effect.all({
          turn: openHarnessTurn(options),
          readSandboxFile: leasedSandboxFileReader({
            conversationId: options.conversationId,
            user: options.user,
          }),
        }),
    },
  );
