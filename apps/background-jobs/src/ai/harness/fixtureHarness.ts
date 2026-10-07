import type {
  HarnessV1,
  HarnessV1ContinueTurnState,
  HarnessV1Prompt,
  HarnessV1PromptControl,
  HarnessV1PromptTurnOptions,
  HarnessV1ResumeSessionState,
  HarnessV1Session,
  HarnessV1StartOptions,
} from "@ai-sdk/harness";
import type { BuildHarnessOptions, HarnessKind } from "@reintersect/effect/ai/harness";
import type { FixtureProfile, FixtureScenario, FixtureScript } from "./fixtureHarnessSteps";
import type { FixtureSessionState, FixtureTurn } from "./fixtureHarnessTurn";
import { HarnessCapabilityUnsupportedError } from "@ai-sdk/harness";
import { HarnessAdapters } from "@reintersect/effect/ai/harness";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import {
  Array,
  Cause,
  Effect,
  Exit,
  Layer,
  Option,
  Predicate,
  pipe,
  Redacted,
  Ref,
  Runtime,
  Schema,
} from "effect";
import { CLAUDE_FIXTURE_PROFILE } from "./fixtureHarnessClaude";
import { CODEX_FIXTURE_PROFILE } from "./fixtureHarnessCodex";
import {
  answerFixtureTurn,
  closeFixtureTurn,
  endFixtureTurn,
  FixtureHarnessClosedError,
  interjectFixtureTurn,
  openFixtureTurn,
  runFixtureTurn,
  steerFixtureTurn,
} from "./fixtureHarnessTurn";

type PromiseRunner = <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;

type TurnOptions = Pick<HarnessV1PromptTurnOptions, "prompt" | "emit" | "model" | "abortSignal">;

interface ScenarioKeyword {
  readonly scenario: FixtureScenario;
  readonly keyword: RegExp;
}

interface FixtureSessionOptions {
  readonly profile: FixtureProfile;
  readonly start: HarnessV1StartOptions;
  readonly state: FixtureSessionState;
  readonly run: PromiseRunner;
}

interface StartSessionOptions {
  readonly profile: FixtureProfile;
  readonly accessToken: Redacted.Redacted<string>;
  readonly start: HarnessV1StartOptions;
}

interface MakeFixtureHarnessOptions {
  readonly kind: HarnessKind;
  readonly accessToken: Redacted.Redacted<string>;
  readonly runtime: Runtime.Runtime<never>;
}

const PROFILES = {
  claudeCode: CLAUDE_FIXTURE_PROFILE,
  codex: CODEX_FIXTURE_PROFILE,
} satisfies Record<HarnessKind, FixtureProfile>;

const SCENARIO_KEYWORDS: ReadonlyArray<ScenarioKeyword> = [
  { scenario: "compaction", keyword: /^\/compact\b/ },
  { scenario: "failure", keyword: /\bunauthorized\b/ },
  { scenario: "question", keyword: /\bask me\b/ },
  { scenario: "subagent", keyword: /\bsubagent/ },
  { scenario: "monitor", keyword: /\bmonitor\b/ },
  { scenario: "background", keyword: /\bbackground\b/ },
  { scenario: "webSearch", keyword: /\bweb search\b/ },
  { scenario: "plan", keyword: /\bmake a plan\b/ },
  { scenario: "tools", keyword: /\bedit files\b/ },
  { scenario: "long", keyword: /\blong task\b/ },
];

const METADATA_BLOCK = new RegExp(
  `${SYSTEM_METADATA_OPEN_TAG}[\\s\\S]*?${SYSTEM_METADATA_CLOSE_TAG}`,
  "g",
);

const CLOSED_MID_TURN = "The fixture harness closed before the turn finished.";

const ResumedTurns = Schema.Struct({ fixtureTurns: Schema.Number });

const contentText = (content: Exclude<HarnessV1Prompt, string>["content"]) =>
  Predicate.isString(content)
    ? content
    : pipe(
        content,
        Array.filterMap((part) => (part.type === "text" ? Option.some(part.text) : Option.none())),
        Array.join("\n\n"),
      );

const promptText = (prompt: HarnessV1Prompt) =>
  (Predicate.isString(prompt) ? prompt : contentText(prompt.content))
    .replaceAll(METADATA_BLOCK, "")
    .trim();

const selectScript = (profile: FixtureProfile, text: string) =>
  pipe(
    SCENARIO_KEYWORDS,
    Array.findFirst(({ scenario, keyword }) =>
      keyword.test(text.toLowerCase())
        ? Option.fromNullable(profile.scripts[scenario])
        : Option.none(),
    ),
    Option.getOrElse(() => profile.scripts.echo),
  );

const promiseRunner =
  (runtime: Runtime.Runtime<never>): PromiseRunner =>
  (effect) =>
    Runtime.runPromiseExit(runtime)(effect).then((exit) =>
      Exit.isSuccess(exit) ? exit.value : Promise.reject(Cause.squash(exit.cause)),
    );

const fixtureSession = ({ profile, start, state, run }: FixtureSessionOptions) => {
  const nativeSessionId = `fixture-${start.sessionId}`;
  const closed = Exit.fail(new FixtureHarnessClosedError({ message: CLOSED_MID_TURN }));

  const lifecycleData = Ref.get(state.turns).pipe(
    Effect.map((turns) => ({ ...profile.resumeData(nativeSessionId), fixtureTurns: turns })),
  );

  const resumeState = lifecycleData.pipe(
    Effect.map(
      (data) =>
        ({
          type: "resume-session",
          harnessId: profile.harnessId,
          specificationVersion: "harness-v1",
          data,
        }) satisfies HarnessV1ResumeSessionState,
    ),
  );

  const control = (script: FixtureScript, options: TurnOptions) =>
    run(openFixtureTurn(state)).then(
      ({ turn, number }) =>
        ({
          submitToolResult: () => run(answerFixtureTurn(turn)),
          submitUserMessage: (text: string) => run(steerFixtureTurn(turn, text)),
          done: run(
            runFixtureTurn({
              steps: script({
                turn: number,
                nativeSessionId,
                model: options.model,
                promptText: promptText(options.prompt),
              }),
              turn,
              emit: options.emit,
              abortSignal: options.abortSignal,
            }).pipe(Effect.ensuring(closeFixtureTurn(state, turn))),
          ),
        }) satisfies HarnessV1PromptControl,
    );

  return {
    sessionId: start.sessionId,
    isResume: start.resumeFrom !== undefined || start.continueFrom !== undefined,
    doPromptTurn: (options) => control(selectScript(profile, promptText(options.prompt)), options),
    doContinueTurn: (options) => control(profile.scripts.echo, { ...options, prompt: "Continue." }),
    doCompact: () =>
      Option.match(profile.compaction, {
        onNone: () =>
          Promise.reject(
            new HarnessCapabilityUnsupportedError({
              message: `Harness '${profile.harnessId}' does not support manual compaction.`,
              harnessId: profile.harnessId,
            }),
          ),
        onSome: (part) => run(interjectFixtureTurn(state, part)),
      }),
    doSuspendTurn: () =>
      run(
        endFixtureTurn(state, Exit.void).pipe(
          Effect.zipRight(lifecycleData),
          Effect.map(
            (data) =>
              ({
                type: "continue-turn",
                harnessId: profile.harnessId,
                specificationVersion: "harness-v1",
                data,
              }) satisfies HarnessV1ContinueTurnState,
          ),
        ),
      ),
    doDetach: () => run(endFixtureTurn(state, Exit.void).pipe(Effect.zipRight(resumeState))),
    doStop: () => run(endFixtureTurn(state, closed).pipe(Effect.zipRight(resumeState))),
    doDestroy: () => run(endFixtureTurn(state, closed)),
  } satisfies HarnessV1Session;
};

const startSession = Effect.fn("fixtureHarness.startSession")(function* ({
  profile,
  accessToken,
  start,
}: StartSessionOptions) {
  const { sandboxSession } = start;

  const rule = profile.credentialRule({
    accessToken: Redacted.value(accessToken),
    headers: start.headers ?? {},
  });
  const network =
    "addRequestTransformations" in sandboxSession ? Option.some(sandboxSession) : Option.none();

  yield* Option.match(network, {
    onNone: () => Effect.void,
    onSome: (session) =>
      Effect.promise(() => session.addRequestTransformations?.([rule]) ?? Promise.resolve()),
  });

  const resumedTurns = pipe(
    Option.fromNullable(start.resumeFrom ?? start.continueFrom),
    Option.flatMap(({ data }) => Schema.decodeUnknownOption(ResumedTurns)(data)),
    Option.match({ onNone: () => 0, onSome: ({ fixtureTurns }) => fixtureTurns }),
  );

  return {
    turns: yield* Ref.make(resumedTurns),
    active: yield* Ref.make(Option.none<FixtureTurn>()),
  };
});

const makeFixtureHarness = ({ kind, accessToken, runtime }: MakeFixtureHarnessOptions) => {
  const profile = PROFILES[kind];
  const run = promiseRunner(runtime);

  return {
    specificationVersion: "harness-v1",
    harnessId: profile.harnessId,
    builtinTools: profile.builtinTools,
    supportsBuiltinToolApprovals: profile.supportsBuiltinToolApprovals,
    supportsBuiltinToolFiltering: true,
    doStart: (start) =>
      run(
        startSession({ profile, accessToken, start }).pipe(
          Effect.map((state) => fixtureSession({ profile, start, state, run })),
        ),
      ),
  } satisfies HarnessV1;
};

export const FixtureHarnessAdaptersLive = Layer.succeed(HarnessAdapters, {
  build: Effect.fn("FixtureHarnessAdapters.build")(function* (options: BuildHarnessOptions) {
    const runtime = yield* Effect.runtime<never>();

    return {
      harness: makeFixtureHarness({
        kind: options.kind,
        accessToken: options.accessToken,
        runtime,
      }),
      headers: {},
    };
  }),
});
