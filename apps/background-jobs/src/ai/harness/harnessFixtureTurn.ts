import type { HarnessAgentSession } from "@reintersect/effect/ai";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import type { HarnessTurn, OpenHarnessTurnOptions } from "./types";
import { HarnessAdapters } from "@reintersect/effect/ai/harness";
import { HARNESS_BRIDGE_PORT } from "@reintersect/effect/previewUrls";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Duration, Effect, Option } from "effect";
import { HarnessSessions } from "#services/harnessSessions";
import { FIXTURE_HARNESS_CREDENTIAL, fixtureHarnessSandboxSession } from "./fixtureHarnessSandbox";
import { HARNESS_PROVIDERS } from "./harnessCredentials";
import {
  credentialPlaceholders,
  resumeSecrets,
  storedResumeState,
  withoutContinuation,
} from "./harnessResumeState";
import { loadHarnessSessionRow, startHarnessSession } from "./harnessTurn";
import { clearTransformations } from "./harnessTurnRelease";

const FIXTURE_STARTUP_TIMEOUT = Duration.seconds(30);

interface ReleaseFixtureTurnOptions {
  readonly conversationId: string;
  readonly session: HarnessAgentSession;
  readonly harnessSandbox: HarnessSandboxSession;
}

const releaseFixtureTurn = Effect.fn("harness.releaseFixtureTurn")(function* ({
  conversationId,
  session,
  harnessSandbox,
}: ReleaseFixtureTurnOptions) {
  const sessions = yield* HarnessSessions;

  yield* session.detach.pipe(
    Effect.flatMap((state) =>
      sessions.saveResumeState({
        conversationId,
        resumeState: Option.some(withoutContinuation(state)),
      }),
    ),
    logAndIgnoreFailure({
      label: "Failed to detach the fixture harness session",
      context: { conversationId },
    }),
  );
  yield* clearTransformations(harnessSandbox);
});

export const openFixtureHarnessTurn = Effect.fn("harness.openFixtureTurn")(function* (
  options: OpenHarnessTurnOptions,
) {
  const adapters = yield* HarnessAdapters;

  const { conversationId, kind } = options;

  yield* Effect.annotateCurrentSpan({ "harness.kind": kind, "conversation.id": conversationId });

  const row = yield* loadHarnessSessionRow(options);
  const harnessSandbox = yield* fixtureHarnessSandboxSession();
  const built = yield* adapters.build({
    kind,
    accessToken: FIXTURE_HARNESS_CREDENTIAL,
    accountId: Option.none(),
    port: HARNESS_BRIDGE_PORT,
    reasoningEffort: options.reasoningEffort,
    startupTimeout: FIXTURE_STARTUP_TIMEOUT,
  });
  const stored = Option.flatMap(Option.fromNullable(row.resumeState), storedResumeState);
  const { agent, session, installed } = yield* startHarnessSession({
    options,
    row,
    built,
    harnessSandbox,
    resumeFrom: stored,
    release: (opened) => releaseFixtureTurn({ conversationId, session: opened, harnessSandbox }),
  });

  return {
    agent,
    session,
    secrets: Array.dedupe([
      ...Option.match(stored, { onNone: () => [], onSome: resumeSecrets }),
      ...credentialPlaceholders(installed),
    ]),
    row,
    provider: HARNESS_PROVIDERS[kind],
    accountRowId: Option.none(),
    harnessSandbox,
  } satisfies HarnessTurn;
});
