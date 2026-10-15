import type {
  HarnessV1NetworkSandboxSession,
  HarnessV1RequestTransformation,
} from "@ai-sdk/harness";
import type {
  Experimental_SandboxProcess,
  Experimental_SandboxSession,
} from "@ai-sdk/provider-utils";
import type { Sandbox as SdkSandbox } from "@vercel/sandbox";
import type { HarnessSandboxSession, HarnessSandboxSessionOptions } from "./types";
import { Buffer } from "node:buffer";
import { createVercelNetworkSandboxSessionFromNativeSandbox } from "@ai-sdk/sandbox-vercel";
import { context, ROOT_CONTEXT } from "@opentelemetry/api";
import {
  Array,
  Cause,
  Chunk,
  Context,
  DefaultServices,
  Effect,
  Equal,
  Exit,
  FiberRef,
  HashSet,
  identity,
  Option,
  Predicate,
  Record,
  Redacted,
  Ref,
  Runtime,
  Stream,
  Tracer,
  Utils,
} from "effect";
import { SECRET_KEY_NAME } from "#utils/redactSecrets";
import {
  HarnessCredentialBrokerError,
  toVercelSandboxError,
  type VercelSandboxError,
} from "./errors";
import { watchBridgeStderr } from "./harnessStderr";

type Transformations = ReadonlyArray<HarnessV1RequestTransformation>;
type SandboxProcessOptions = Parameters<Experimental_SandboxSession["run"]>[0];

const CREDENTIAL_REJECTED = "A model credential cannot be sent into the shared sandbox";
const CREDENTIAL_RULE_MISSING = "No request transformation carries the current model credential";
const CREDENTIAL_RULE_FAILED = "The sandbox could not replace the model credential rule";
const RULE_WITHDRAW_FAILED = "The sandbox could not withdraw the request transformations";
const BROKERING_UNSUPPORTED = "The sandbox session cannot transform outbound requests";

const headerNames = ({ transform }: HarnessV1RequestTransformation) =>
  HashSet.fromIterable(Array.map(Record.keys(transform.headers), (name) => name.toLowerCase()));

const sameIdentity = (
  first: HarnessV1RequestTransformation,
  second: HarnessV1RequestTransformation,
) =>
  Utils.structuralRegion(() => Equal.equals(first.match, second.match)) &&
  Equal.equals(headerNames(first), headerNames(second));

const mergeTransformations = (existing: Transformations, incoming: Transformations) =>
  Array.reduce(incoming, existing, (merged, transformation) =>
    Option.match(
      Array.findFirstIndex(merged, (entry) => sameIdentity(entry, transformation)),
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

interface WatchStderrOptions {
  readonly spawned: Experimental_SandboxProcess;
  readonly environment: Readonly<Record<string, string>>;
  readonly knownCredentials: Ref.Ref<Array.NonEmptyArray<Redacted.Redacted<string>>>;
  readonly options: HarnessSandboxSessionOptions;
}

const watchStderr = ({ spawned, environment, knownCredentials, options }: WatchStderrOptions) =>
  Effect.gen(function* () {
    const credentials = yield* Ref.get(knownCredentials);
    const [forwarded, watched] = yield* Effect.sync(() => spawned.stderr.tee());

    yield* Effect.forkDaemon(
      watchBridgeStderr({
        stderr: watched,
        sensitiveValues: [
          ...Array.map(credentials, Redacted.value),
          ...(options.sensitiveValues ?? []),
          ...Record.values(
            Record.filter(environment, (_value, name) => SECRET_KEY_NAME.test(name)),
          ),
        ],
        annotations: options.logAnnotations ?? {},
      }),
    );

    return {
      ...spawned,
      stdout: spawned.stdout,
      stderr: forwarded,
      wait: () => spawned.wait(),
      kill: () => spawned.kill(),
    } satisfies Experimental_SandboxProcess;
  });

export const makeHarnessSandboxSession = Effect.fn("vercelSandbox.harnessSession")(function* (
  nativeSandbox: SdkSandbox,
  options: HarnessSandboxSessionOptions,
) {
  const runtime = yield* Effect.runtime<never>();
  const tracer = yield* Effect.tracer;
  const loggers = yield* FiberRef.currentLoggers;
  const minimumLogLevel = yield* FiberRef.currentMinimumLogLevel;

  const bridgeRuntime = Runtime.defaultRuntime.pipe(
    Runtime.setFiberRef(
      DefaultServices.currentServices,
      Context.add(DefaultServices.liveServices, Tracer.Tracer, tracer),
    ),
    Runtime.setFiberRef(FiberRef.currentLoggers, loggers),
    Runtime.setFiberRef(FiberRef.currentMinimumLogLevel, minimumLogLevel),
  );
  const currentCredential = yield* Ref.make(options.credential);
  const knownCredentials = yield* Ref.make(Array.of(options.credential));
  const installed = yield* Ref.make<Transformations>([]);
  const mutations = yield* Effect.makeSemaphore(1);

  const base = yield* Effect.sync(() =>
    createVercelNetworkSandboxSessionFromNativeSandbox(nativeSandbox),
  );
  const brokering = yield* Effect.all({
    add: Effect.fromNullable(base.addRequestTransformations),
    set: Effect.fromNullable(base.setRequestTransformations),
  }).pipe(
    Effect.mapError(() => new HarnessCredentialBrokerError({ message: BROKERING_UNSUPPORTED })),
  );

  const toPromise =
    (span: string, executionRuntime = runtime) =>
    <A>(effect: Effect.Effect<A, HarnessCredentialBrokerError | VercelSandboxError>) =>
      Runtime.runPromiseExit(executionRuntime, effect.pipe(Effect.withSpan(span))).then((exit) =>
        Exit.match(exit, {
          onFailure: (cause) => Promise.reject(Cause.squash(cause)),
          onSuccess: (value) => value,
        }),
      );

  const sdkCall = <A>(operation: string, attempt: () => PromiseLike<A>) =>
    Effect.tryPromise({
      try: attempt,
      catch: (error) =>
        toVercelSandboxError({
          error,
          operation: `harnessSession.${operation}`,
          resourceId: base.id,
        }),
    });

  const rejectCredential = (contains: (credential: string) => boolean) =>
    Ref.get(knownCredentials).pipe(
      Effect.filterOrFail(
        (credentials) =>
          !Array.some(credentials, (credential) => contains(Redacted.value(credential))),
        () => new HarnessCredentialBrokerError({ message: CREDENTIAL_REJECTED }),
      ),
    );

  const rejectText = (values: ReadonlyArray<string>) =>
    rejectCredential((credential) => Array.some(values, (value) => value.includes(credential)));

  const rejectBytes = (content: Uint8Array) =>
    rejectCredential((credential) =>
      Buffer.from(content.buffer, content.byteOffset, content.byteLength).includes(credential),
    );

  const withEnvironment = (request: SandboxProcessOptions) => {
    const env = { ...options.environment, ...request.env };

    return rejectText([request.command, ...Record.values(env)]).pipe(
      Effect.as({ ...request, env }),
    );
  };

  const guard = (surface: Experimental_SandboxSession): Experimental_SandboxSession => ({
    description: surface.description,
    readFile: (request) =>
      sdkCall("readFile", () => surface.readFile(request)).pipe(
        toPromise("vercelSandbox.harnessSession.readFile"),
      ),
    readBinaryFile: (request) =>
      sdkCall("readBinaryFile", () => surface.readBinaryFile(request)).pipe(
        toPromise("vercelSandbox.harnessSession.readBinaryFile"),
      ),
    readTextFile: (request) =>
      sdkCall("readTextFile", () => surface.readTextFile(request)).pipe(
        toPromise("vercelSandbox.harnessSession.readTextFile"),
      ),
    writeFile: ({ content, ...request }) =>
      Stream.fromReadableStream({ evaluate: () => content, onError: identity }).pipe(
        Stream.runCollect,
        Effect.orDie,
        Effect.map((chunks) => Buffer.concat(Chunk.toReadonlyArray(chunks))),
        Effect.tap(rejectBytes),
        Effect.flatMap((bytes) =>
          sdkCall("writeFile", () => surface.writeBinaryFile({ ...request, content: bytes })),
        ),
        toPromise("vercelSandbox.harnessSession.writeFile"),
      ),
    writeBinaryFile: (request) =>
      rejectBytes(request.content).pipe(
        Effect.zipRight(sdkCall("writeBinaryFile", () => surface.writeBinaryFile(request))),
        toPromise("vercelSandbox.harnessSession.writeBinaryFile"),
      ),
    writeTextFile: (request) =>
      rejectText([request.content]).pipe(
        Effect.zipRight(sdkCall("writeTextFile", () => surface.writeTextFile(request))),
        toPromise("vercelSandbox.harnessSession.writeTextFile"),
      ),
    run: (request) =>
      withEnvironment(request).pipe(
        Effect.flatMap((guarded) => sdkCall("run", () => surface.run(guarded))),
        toPromise("vercelSandbox.harnessSession.run"),
      ),
    spawn: (request) =>
      context.with(ROOT_CONTEXT, () =>
        withEnvironment(request).pipe(
          Effect.flatMap((guarded) =>
            sdkCall("spawn", () => surface.spawn(guarded)).pipe(
              Effect.flatMap((spawned) =>
                watchStderr({ spawned, environment: guarded.env, knownCredentials, options }),
              ),
            ),
          ),
          toPromise("vercelSandbox.harnessSession.spawn", bridgeRuntime),
        ),
      ),
  });

  const session: HarnessV1NetworkSandboxSession = {
    ...guard(base),
    id: base.id,
    defaultWorkingDirectory: options.workingDirectory,
    get ports() {
      return base.ports;
    },
    getPortEndpoint: (request) =>
      sdkCall("getPortEndpoint", () => base.getPortEndpoint(request)).pipe(
        toPromise("vercelSandbox.harnessSession.getPortEndpoint"),
      ),
    getPortUrl: (request) =>
      sdkCall("getPortUrl", () => base.getPortUrl(request)).pipe(
        toPromise("vercelSandbox.harnessSession.getPortUrl"),
      ),
    stop: () => Promise.resolve(),
    destroy: () => Promise.resolve(),
    setNetworkPolicy: (policy) =>
      sdkCall("setNetworkPolicy", () => base.setNetworkPolicy?.(policy) ?? Promise.resolve()).pipe(
        toPromise("vercelSandbox.harnessSession.setNetworkPolicy"),
      ),
    setPorts: (ports, request) =>
      sdkCall("setPorts", () => base.setPorts?.(ports, request) ?? Promise.resolve()).pipe(
        toPromise("vercelSandbox.harnessSession.setPorts"),
      ),
    addRequestTransformations: (transformations) =>
      sdkCall("addRequestTransformations", () => brokering.add(transformations)).pipe(
        Effect.zipRight(
          Ref.update(installed, (recorded) => mergeTransformations(recorded, transformations)),
        ),
        mutations.withPermits(1),
        toPromise("vercelSandbox.harnessSession.addRequestTransformations"),
      ),
    setRequestTransformations: (transformations) =>
      sdkCall("setRequestTransformations", () => brokering.set(transformations)).pipe(
        Effect.zipRight(Ref.set(installed, transformations)),
        mutations.withPermits(1),
        toPromise("vercelSandbox.harnessSession.setRequestTransformations"),
      ),
    restricted: () => guard(base.restricted()),
  };

  const reissueCredential = Effect.fn("vercelSandbox.harnessSession.reissueCredential")(function* (
    next: Redacted.Redacted<string>,
  ) {
    const previous = Redacted.value(yield* Ref.get(currentCredential));
    const recorded = yield* Ref.get(installed);

    const carrying = Array.filter(recorded, (rule) => carriesCredential(rule, previous));
    if (Array.isEmptyReadonlyArray(carrying))
      return yield* new HarnessCredentialBrokerError({ message: CREDENTIAL_RULE_MISSING });

    const swap = swapCredential(previous, Redacted.value(next));

    yield* Effect.tryPromise({
      try: () => brokering.add(Array.map(carrying, swap)),
      catch: () => new HarnessCredentialBrokerError({ message: CREDENTIAL_RULE_FAILED }),
    });
    yield* Ref.set(installed, Array.map(recorded, swap));
    yield* Ref.set(currentCredential, next);
    yield* Ref.update(knownCredentials, Array.append(next));
  }, mutations.withPermits(1));

  const withdrawRequestTransformations = Effect.fn(
    "vercelSandbox.harnessSession.withdrawRequestTransformations",
  )(function* (predicate: Predicate.Predicate<HarnessV1RequestTransformation>) {
    const recorded = yield* Ref.get(installed);

    const kept = Array.filter(recorded, Predicate.not(predicate));
    if (kept.length === recorded.length) return;

    yield* Effect.tryPromise({
      try: () => brokering.set(kept),
      catch: () => new HarnessCredentialBrokerError({ message: RULE_WITHDRAW_FAILED }),
    });
    yield* Ref.set(installed, kept);
  }, mutations.withPermits(1));

  return {
    installedTransformations: Ref.get(installed),
    reissueCredential,
    withdrawRequestTransformations,
    session,
  } satisfies HarnessSandboxSession;
});
