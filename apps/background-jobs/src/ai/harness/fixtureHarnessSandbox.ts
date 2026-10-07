import type {
  HarnessV1NetworkSandboxSession,
  HarnessV1RequestTransformation,
} from "@ai-sdk/harness";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import { HARNESS_BRIDGE_PORT } from "@reintersect/effect/previewUrls";
import { HarnessCredentialBrokerError } from "@reintersect/effect/services";
import {
  Array,
  Effect,
  Equal,
  Option,
  Predicate,
  Record,
  Redacted,
  Ref,
  Runtime,
  Utils,
} from "effect";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";

type Transformations = ReadonlyArray<HarnessV1RequestTransformation>;

type SandboxFiles = ReturnType<HarnessV1NetworkSandboxSession["restricted"]>;

export interface FixtureHarnessSandboxOptions {
  readonly credential?: Redacted.Redacted<string>;
}

export const FIXTURE_HARNESS_CREDENTIAL = Redacted.make("fixture-harness-credential");

const FIXTURE_SANDBOX_ID = "fixture-harness-sandbox";

const CREDENTIAL_RULE_MISSING = "No request transformation carries the current model credential";

const emptyStream = () =>
  new ReadableStream<Uint8Array>({
    start: (controller) => controller.close(),
  });

const sameMatch = (first: HarnessV1RequestTransformation, second: HarnessV1RequestTransformation) =>
  Utils.structuralRegion(() => Equal.equals(first.match, second.match));

const mergeTransformations = (existing: Transformations, incoming: Transformations) =>
  Array.reduce(incoming, existing, (merged, transformation) =>
    Option.match(
      Array.findFirstIndex(merged, (entry) => sameMatch(entry, transformation)),
      {
        onNone: () => Array.append(merged, transformation),
        onSome: (index) => Array.replace(merged, index, transformation),
      },
    ),
  );

const carriesCredential = (transformation: HarnessV1RequestTransformation, credential: string) =>
  Record.some(transformation.transform.headers, (value) => value.includes(credential));

const swapCredential =
  (previous: string, next: string) => (transformation: HarnessV1RequestTransformation) => ({
    ...transformation,
    transform: {
      headers: Record.map(transformation.transform.headers, (value) =>
        value.replaceAll(previous, next),
      ),
    },
  });

const fixtureSandbox: SandboxFiles = {
  description: "Fixture sandbox. Nothing runs here.",
  readFile: () => Promise.resolve(null),
  readBinaryFile: () => Promise.resolve(null),
  readTextFile: () => Promise.resolve(null),
  writeFile: () => Promise.resolve(),
  writeBinaryFile: () => Promise.resolve(),
  writeTextFile: () => Promise.resolve(),
  run: () => Promise.resolve({ exitCode: 0, stdout: "", stderr: "" }),
  spawn: () =>
    Promise.resolve({
      stdout: emptyStream(),
      stderr: emptyStream(),
      wait: () => Promise.resolve({ exitCode: 0 }),
      kill: () => Promise.resolve(),
    }),
};

export const fixtureHarnessSandboxSession = Effect.fn("fixtureHarness.sandboxSession")(function* ({
  credential = FIXTURE_HARNESS_CREDENTIAL,
}: FixtureHarnessSandboxOptions = {}) {
  const runtime = yield* Effect.runtime<never>();
  const currentCredential = yield* Ref.make(credential);
  const installed = yield* Ref.make<Transformations>([]);

  const runPromise = Runtime.runPromise(runtime);

  const endpoint = ({ port }: { readonly port: number }) => `wss://fixture-${port}.invalid`;

  const session: HarnessV1NetworkSandboxSession = {
    ...fixtureSandbox,
    id: FIXTURE_SANDBOX_ID,
    defaultWorkingDirectory: SANDBOX_WORKSPACE_DIR,
    ports: [HARNESS_BRIDGE_PORT],
    getPortEndpoint: (request) => Promise.resolve({ url: endpoint(request) }),
    getPortUrl: (request) => Promise.resolve(endpoint(request)),
    stop: () => Promise.resolve(),
    destroy: () => Promise.resolve(),
    setNetworkPolicy: () => Promise.resolve(),
    setPorts: () => Promise.resolve(),
    addRequestTransformations: (transformations) =>
      Ref.update(installed, (recorded) => mergeTransformations(recorded, transformations)).pipe(
        runPromise,
      ),
    setRequestTransformations: (transformations) =>
      Ref.set(installed, transformations).pipe(runPromise),
    restricted: () => fixtureSandbox,
  };

  const reissueCredential = Effect.fn("fixtureHarness.reissueCredential")(function* (
    next: Redacted.Redacted<string>,
  ) {
    const previous = Redacted.value(yield* Ref.get(currentCredential));
    const recorded = yield* Ref.get(installed);

    if (!Array.some(recorded, (rule) => carriesCredential(rule, previous)))
      return yield* new HarnessCredentialBrokerError({ message: CREDENTIAL_RULE_MISSING });

    yield* Ref.set(installed, Array.map(recorded, swapCredential(previous, Redacted.value(next))));
    yield* Ref.set(currentCredential, next);
  });

  const withdrawRequestTransformations = (
    predicate: Predicate.Predicate<HarnessV1RequestTransformation>,
  ) => Ref.update(installed, Array.filter(Predicate.not(predicate)));

  return {
    installedTransformations: Ref.get(installed),
    reissueCredential,
    withdrawRequestTransformations,
    session,
  } satisfies HarnessSandboxSession;
});
