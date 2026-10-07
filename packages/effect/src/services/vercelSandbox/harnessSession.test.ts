import type {
  HarnessV1NetworkSandboxSession,
  HarnessV1RequestTransformation,
} from "@ai-sdk/harness";
import type { NetworkPolicy, Sandbox as SdkSandbox } from "@vercel/sandbox";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashMap, Logger, Option, Redacted, Ref, Schedule } from "effect";
import { HarnessCredentialBrokerError, VercelSandboxOperationFailedError } from "./errors";
import { VercelSandboxInstance } from "./sandbox";

const REAL = "sk-ant-oat01-real-subscription-token";
const NEXT = "sk-ant-oat01-rotated-subscription-token";
const PLACEHOLDER = "aisdkhc_placeholder";

const HARNESS_ENVIRONMENT = {
  CLAUDE_CONFIG_DIR: "/reintersect/.reintersect-harness/claude",
  SHARED: "harness",
};

const ACCOUNT_RULE = {
  match: { host: "chatgpt.com", path: { startsWith: "/backend-api/codex" } },
  transform: { headers: { "ChatGPT-Account-ID": "account-1" } },
};

interface CommandRequest {
  readonly args?: ReadonlyArray<string>;
  readonly cmd: string;
  readonly detached?: boolean;
  readonly env?: Readonly<Record<string, string>>;
}

interface FileWrite {
  readonly content: Uint8Array;
  readonly path: string;
}

const PUSH_RULE = {
  match: {
    host: "github.com",
    headers: [{ key: { exact: "authorization" }, value: { exact: "Basic push-placeholder" } }],
  },
  transform: { headers: { authorization: "Basic push-token" } },
};

const isPushRule = (rule: HarnessV1RequestTransformation) => rule.match.host === "github.com";

const credentialRule = (credential: string) => ({
  match: {
    host: "api.anthropic.com",
    headers: [{ key: { exact: "Authorization" }, value: { exact: `Bearer ${PLACEHOLDER}` } }],
  },
  transform: { headers: { Authorization: `Bearer ${credential}` } },
});

const streamOf = (text: string) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });

const makeNativeSandbox = () => {
  const commands: Array<CommandRequest> = [];
  const writes: Array<FileWrite> = [];
  const policies: Array<NetworkPolicy> = [];
  const lifecycle = { deleted: 0, stopped: 0 };
  const native = {
    name: "sandbox",
    routes: [
      { port: 3199, subdomain: "gateway" },
      { port: 3198, subdomain: "bridge" },
    ],
    currentSession: () => ({ cwd: "/vercel/sandbox", networkPolicy: "allow-all" }),
    domain: (port: number) => `https://port-${port}.vercel.run`,
    runCommand: (request: CommandRequest) => {
      commands.push(request);

      return Promise.resolve({
        exitCode: 0,
        logs: () => [],
        stderr: () => Promise.resolve(""),
        stdout: () => Promise.resolve("done"),
        wait: () => Promise.resolve({ exitCode: 0 }),
      });
    },
    writeFiles: (files: ReadonlyArray<FileWrite>) => {
      writes.push(...files);

      return Promise.resolve();
    },
    update: ({ networkPolicy }: { readonly networkPolicy: NetworkPolicy }) => {
      policies.push(networkPolicy);

      return Promise.resolve();
    },
    stop: () => {
      lifecycle.stopped += 1;

      return Promise.resolve({});
    },
    delete: () => {
      lifecycle.deleted += 1;

      return Promise.resolve();
    },
  } as unknown as SdkSandbox;

  return { commands, lifecycle, native, policies, writes };
};

const openHarnessSession = (native: SdkSandbox) =>
  Effect.gen(function* () {
    const sandbox = yield* Ref.make(native);
    const leaseCommitted = yield* Ref.make(true);

    const instance = new VercelSandboxInstance({
      created: false,
      credentials: { projectId: "project", teamId: "team", token: "token" },
      id: "sandbox",
      leaseCommitted,
      sandbox,
    });

    return yield* instance.harnessSession({
      credential: Redacted.make(REAL),
      environment: HARNESS_ENVIRONMENT,
      workingDirectory: "/vercel/sandbox/workspace",
    });
  });

const addTransformations = (
  session: HarnessV1NetworkSandboxSession,
  transformations: ReadonlyArray<HarnessV1RequestTransformation>,
) => Effect.promise(() => Promise.resolve(session.addRequestTransformations?.(transformations)));

const rejection = (attempt: () => PromiseLike<unknown>) =>
  Effect.promise(() =>
    Promise.resolve(attempt()).then(
      () => new Error("The sandbox call was expected to reject"),
      (error: unknown) => error,
    ),
  );

describe("VercelSandboxInstance.harnessSession", () => {
  it.effect("runs harness commands in the configured workspace with its environment", () =>
    Effect.gen(function* () {
      const { commands, native } = makeNativeSandbox();
      const { session } = yield* openHarnessSession(native);

      yield* Effect.promise(() =>
        session.run({ command: "claude --version", env: { SHARED: "call" } }),
      );
      yield* Effect.promise(() => session.spawn({ command: "node bridge.mjs" }));
      yield* Effect.promise(() => session.restricted().run({ command: 'printf "%s" "$HOME"' }));

      const endpoint = yield* Effect.promise(() =>
        session.getPortEndpoint({ port: 3198, protocol: "ws" }),
      );

      expect(session.defaultWorkingDirectory).toBe("/vercel/sandbox/workspace");
      expect(session.ports).toEqual([3199, 3198]);
      expect(endpoint).toEqual({ url: "wss://port-3198.vercel.run/" });
      expect(commands).toEqual([
        {
          args: ["-c", "claude --version"],
          cmd: "bash",
          env: { ...HARNESS_ENVIRONMENT, SHARED: "call" },
        },
        { args: ["-c", "node bridge.mjs"], cmd: "bash", detached: true, env: HARNESS_ENVIRONMENT },
        { args: ["-c", 'printf "%s" "$HOME"'], cmd: "bash", env: HARNESS_ENVIRONMENT },
      ]);
    }),
  );

  it.effect("never stops or destroys the shared sandbox", () =>
    Effect.gen(function* () {
      const { lifecycle, native } = makeNativeSandbox();
      const { session } = yield* openHarnessSession(native);

      yield* Effect.promise(() => session.stop());
      yield* Effect.promise(() => session.destroy());

      expect(lifecycle).toEqual({ deleted: 0, stopped: 0 });
    }),
  );

  it.effect("records installed transformations by rule identity", () =>
    Effect.gen(function* () {
      const { native, policies } = makeNativeSandbox();
      const { installedTransformations, session } = yield* openHarnessSession(native);

      yield* addTransformations(session, [credentialRule(REAL), ACCOUNT_RULE]);
      yield* addTransformations(session, [credentialRule(REAL)]);

      expect(yield* installedTransformations).toEqual([credentialRule(REAL), ACCOUNT_RULE]);
      expect(policies).toHaveLength(1);
      expect(policies[0]).toMatchObject({
        allow: { "*": [], "api.anthropic.com": [{}], "chatgpt.com": [{}] },
      });

      yield* Effect.promise(() =>
        Promise.resolve(session.setRequestTransformations?.([ACCOUNT_RULE])),
      );

      expect(yield* installedTransformations).toEqual([ACCOUNT_RULE]);
    }),
  );

  it.effect("keeps every known credential out of commands, environments and files", () =>
    Effect.gen(function* () {
      const { commands, native, writes } = makeNativeSandbox();
      const { session } = yield* openHarnessSession(native);

      const failures = yield* Effect.forEach(
        [
          () => session.run({ command: `curl -H "Authorization: Bearer ${REAL}" https://x.test` }),
          () => session.spawn({ command: "claude", env: { CLAUDE_CODE_OAUTH_TOKEN: REAL } }),
          () => session.restricted().run({ command: `echo ${REAL}` }),
          () => session.writeTextFile({ path: "/tmp/token", content: `token=${REAL}` }),
          () =>
            session.writeBinaryFile({
              path: "/tmp/token.bin",
              content: new TextEncoder().encode(`\u0000${REAL}\u0000`),
            }),
          () => session.writeFile({ path: "/tmp/token.stream", content: streamOf(REAL) }),
        ],
        rejection,
      );

      for (const failure of failures) {
        expect(failure).toBeInstanceOf(HarnessCredentialBrokerError);
        expect(`${String(failure)} ${JSON.stringify(failure)}`).not.toContain(REAL);
      }

      expect(commands).toEqual([]);
      expect(writes).toEqual([]);

      yield* Effect.promise(() =>
        session.writeFile({ path: "/tmp/notes.txt", content: streamOf("hello") }),
      );

      expect(writes.map(({ content, path }) => [path, Buffer.from(content).toString()])).toEqual([
        ["/tmp/notes.txt", "hello"],
      ]);
    }),
  );

  it.effect("reissues the credential in exactly the rules that carried it", () =>
    Effect.gen(function* () {
      const { native, policies } = makeNativeSandbox();
      const { installedTransformations, reissueCredential, session } =
        yield* openHarnessSession(native);

      yield* addTransformations(session, [credentialRule(REAL), ACCOUNT_RULE]);
      yield* reissueCredential(Redacted.make(NEXT));

      expect(yield* installedTransformations).toEqual([credentialRule(NEXT), ACCOUNT_RULE]);
      expect(policies).toHaveLength(2);
      expect(policies.at(-1)).toEqual({
        allow: {
          "*": [],
          "api.anthropic.com": [
            {
              match: {
                headers: [
                  { key: { exact: "Authorization" }, value: { exact: `Bearer ${PLACEHOLDER}` } },
                ],
              },
              transform: [{ headers: { Authorization: `Bearer ${NEXT}` } }],
            },
          ],
          "chatgpt.com": [
            {
              match: { path: { startsWith: "/backend-api/codex" } },
              transform: [{ headers: { "ChatGPT-Account-ID": "account-1" } }],
            },
          ],
        },
      });

      const retired = yield* rejection(() => session.run({ command: `echo ${REAL}` }));
      const current = yield* rejection(() => session.run({ command: `echo ${NEXT}` }));

      expect(retired).toBeInstanceOf(HarnessCredentialBrokerError);
      expect(current).toBeInstanceOf(HarnessCredentialBrokerError);
    }),
  );

  it.effect("hands the harness a sanitised sandbox error instead of the raw SDK rejection", () =>
    Effect.gen(function* () {
      const { native } = makeNativeSandbox();
      const echoing = {
        ...native,
        runCommand: () => Promise.reject(new Error(`Rejected environment: SHARED=${REAL}-echo`)),
        update: () => Promise.reject(new Error(`Rejected policy: Bearer ${REAL}`)),
      } as unknown as SdkSandbox;
      const { session } = yield* openHarnessSession(echoing);

      const failures = yield* Effect.forEach(
        [
          () => session.run({ command: "claude --version" }),
          () => session.spawn({ command: "node bridge.mjs" }),
          () => session.addRequestTransformations?.([credentialRule(REAL)]) ?? Promise.resolve(),
        ],
        rejection,
      );

      for (const failure of failures) {
        expect(failure).toBeInstanceOf(VercelSandboxOperationFailedError);
        expect(`${String(failure)} ${JSON.stringify(failure)}`).not.toContain(REAL);
      }
    }),
  );

  it.effect("refuses to reissue when no rule carries the current credential", () =>
    Effect.gen(function* () {
      const { native, policies } = makeNativeSandbox();
      const { reissueCredential, session } = yield* openHarnessSession(native);

      const unprotected = yield* Effect.flip(reissueCredential(Redacted.make(NEXT)));

      yield* addTransformations(session, [ACCOUNT_RULE]);

      const unrelated = yield* Effect.flip(reissueCredential(Redacted.make(NEXT)));

      expect(unprotected).toBeInstanceOf(HarnessCredentialBrokerError);
      expect(unrelated).toBeInstanceOf(HarnessCredentialBrokerError);
      expect(JSON.stringify(unrelated)).not.toContain(NEXT);
      expect(policies).toHaveLength(1);
    }),
  );

  it.effect("withdraws only the matching transformations from the policy", () =>
    Effect.gen(function* () {
      const { native, policies } = makeNativeSandbox();
      const {
        installedTransformations,
        reissueCredential,
        session,
        withdrawRequestTransformations,
      } = yield* openHarnessSession(native);

      yield* addTransformations(session, [credentialRule(REAL), ACCOUNT_RULE, PUSH_RULE]);
      yield* withdrawRequestTransformations(isPushRule);

      expect(yield* installedTransformations).toEqual([credentialRule(REAL), ACCOUNT_RULE]);
      expect(policies).toHaveLength(2);
      expect(policies.at(-1)).toMatchObject({
        allow: { "*": [], "api.anthropic.com": [{}], "chatgpt.com": [{}] },
      });
      expect(JSON.stringify(policies.at(-1))).not.toContain("github.com");

      yield* reissueCredential(Redacted.make(NEXT));

      expect(yield* installedTransformations).toEqual([credentialRule(NEXT), ACCOUNT_RULE]);
    }),
  );

  it.effect("leaves the policy alone when no transformation matches", () =>
    Effect.gen(function* () {
      const { native, policies } = makeNativeSandbox();
      const { installedTransformations, session, withdrawRequestTransformations } =
        yield* openHarnessSession(native);

      yield* addTransformations(session, [credentialRule(REAL)]);
      yield* withdrawRequestTransformations(isPushRule);

      expect(yield* installedTransformations).toEqual([credentialRule(REAL)]);
      expect(policies).toHaveLength(1);
    }),
  );

  it.effect("keeps a concurrent addition while it withdraws a rule", () =>
    Effect.gen(function* () {
      const { native, policies } = makeNativeSandbox();
      const { installedTransformations, session, withdrawRequestTransformations } =
        yield* openHarnessSession(native);

      yield* addTransformations(session, [credentialRule(REAL), PUSH_RULE]);
      yield* Effect.all(
        [withdrawRequestTransformations(isPushRule), addTransformations(session, [ACCOUNT_RULE])],
        { concurrency: "unbounded", discard: true },
      );

      expect(yield* installedTransformations).toEqual([credentialRule(REAL), ACCOUNT_RULE]);
      expect(policies.at(-1)).toMatchObject({
        allow: { "api.anthropic.com": [{}], "chatgpt.com": [{}] },
      });
      expect(JSON.stringify(policies.at(-1))).not.toContain("github.com");
    }),
  );

  it.effect("keeps its record and hides the values when the sandbox refuses a withdrawal", () =>
    Effect.gen(function* () {
      const { native } = makeNativeSandbox();
      const updates: Array<NetworkPolicy> = [];
      const refusing = {
        ...native,
        update: ({ networkPolicy }: { readonly networkPolicy: NetworkPolicy }) => {
          updates.push(networkPolicy);

          return updates.length === 1
            ? Promise.resolve()
            : Promise.reject(new Error(`Rejected policy: Bearer ${REAL}`));
        },
      } as unknown as SdkSandbox;
      const { installedTransformations, session, withdrawRequestTransformations } =
        yield* openHarnessSession(refusing);

      yield* addTransformations(session, [credentialRule(REAL), PUSH_RULE]);

      const error = yield* Effect.flip(withdrawRequestTransformations(isPushRule));

      expect(error).toBeInstanceOf(HarnessCredentialBrokerError);
      expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(REAL);
      expect(yield* installedTransformations).toEqual([credentialRule(REAL), PUSH_RULE]);
    }),
  );

  it.live("hands the harness its bridge stderr and logs a redacted copy for the turn", () => {
    const logged: Array<{ readonly message: unknown; readonly conversationId: unknown }> = [];
    const collect = Logger.make(({ annotations, message }) => {
      logged.push({
        message,
        conversationId: Option.getOrUndefined(HashMap.get(annotations, "conversationId")),
      });
    });

    return Effect.gen(function* () {
      const { native } = makeNativeSandbox();
      const crashing = {
        ...native,
        runCommand: () =>
          Promise.resolve({
            cmdId: "bridge",
            exitCode: null,
            logs: () => [{ stream: "stderr", data: `listen EADDRINUSE 0.0.0.0:3198 ${REAL}\n` }],
            wait: () => Promise.resolve({ exitCode: 1 }),
          }),
      } as unknown as SdkSandbox;
      const instance = new VercelSandboxInstance({
        created: false,
        credentials: { projectId: "project", teamId: "team", token: "token" },
        id: "sandbox",
        leaseCommitted: yield* Ref.make(true),
        sandbox: yield* Ref.make(crashing),
      });
      const { session } = yield* instance.harnessSession({
        credential: Redacted.make(REAL),
        environment: HARNESS_ENVIRONMENT,
        workingDirectory: "/vercel/sandbox/workspace",
        logAnnotations: { conversationId: "conversation-1" },
      });

      const spawned = yield* Effect.promise(() =>
        Promise.resolve(session.spawn({ command: "node bridge.mjs" })),
      );
      const forwarded = yield* Effect.promise(() => new Response(spawned.stderr).text());

      yield* Effect.sync(() => logged.length).pipe(
        Effect.repeat({ schedule: Schedule.spaced("5 millis"), until: (count) => count >= 1 }),
        Effect.timeout("2 seconds"),
      );

      expect(forwarded).toBe(`listen EADDRINUSE 0.0.0.0:3198 ${REAL}\n`);
      expect(JSON.stringify(logged)).not.toContain(REAL);
      expect(logged).toContainEqual({
        message: [
          "The harness bridge wrote to stderr",
          { line: "listen EADDRINUSE 0.0.0.0:3198 [Redacted]" },
        ],
        conversationId: "conversation-1",
      });
    }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, collect)));
  });

  it.live("redacts the configured secret values from the bridge stderr it logs", () => {
    const logged: Array<unknown> = [];
    const collect = Logger.make(({ message }) => {
      logged.push(message);
    });
    const configured = "postgres://agent:hunter22@db.internal/app";

    return Effect.gen(function* () {
      const { native } = makeNativeSandbox();
      const crashing = {
        ...native,
        runCommand: () =>
          Promise.resolve({
            cmdId: "bridge",
            exitCode: null,
            logs: () => [{ stream: "stderr", data: `could not reach ${configured}\n` }],
            wait: () => Promise.resolve({ exitCode: 1 }),
          }),
      } as unknown as SdkSandbox;
      const instance = new VercelSandboxInstance({
        created: false,
        credentials: { projectId: "project", teamId: "team", token: "token" },
        id: "sandbox",
        leaseCommitted: yield* Ref.make(true),
        sandbox: yield* Ref.make(crashing),
      });
      const { session } = yield* instance.harnessSession({
        credential: Redacted.make(REAL),
        environment: { ...HARNESS_ENVIRONMENT, DATABASE_URL: configured },
        workingDirectory: "/vercel/sandbox/workspace",
        sensitiveValues: [configured],
      });

      const spawned = yield* Effect.promise(() =>
        Promise.resolve(session.spawn({ command: "node bridge.mjs" })),
      );

      yield* Effect.promise(() => new Response(spawned.stderr).text());
      yield* Effect.sync(() => logged.length).pipe(
        Effect.repeat({ schedule: Schedule.spaced("5 millis"), until: (count) => count >= 1 }),
        Effect.timeout("2 seconds"),
      );

      expect(JSON.stringify(logged)).not.toContain("hunter22");
      expect(logged).toContainEqual([
        "The harness bridge wrote to stderr",
        { line: "could not reach [Redacted]" },
      ]);
    }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, collect)));
  });
});
