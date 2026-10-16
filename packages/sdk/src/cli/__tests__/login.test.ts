import type { StoredCredentials } from "#cli/credentials";
import type { RecordedRequest } from "./fixtures";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Layer, Redacted, TestClock } from "effect";
import { CliCredentials } from "#cli/credentials";
import { CliLoginDeniedError } from "#cli/errors";
import { cliHostName, login } from "#cli/login";
import {
  captureConsole,
  fakeHttpClient,
  PlainOutputLive,
  testEnvironment,
  testPlatform,
} from "./fixtures";

const DEVICE = {
  deviceCode: "d".repeat(43),
  userCode: "BCDF-GHJK",
  verificationUri: "https://app.reintersect.com/cli",
  verificationUriComplete: "https://app.reintersect.com/cli?code=BCDF-GHJK",
  interval: 5,
  expiresIn: 600,
};

const CREDENTIAL = {
  apiKey: "rei_minted",
  expiresAt: null,
  member: { id: "member_1", name: "Bruno", email: "bruno@example.com" },
  workspace: { id: "org_1", name: "Acme" },
};

const waiting = (tag: string, extra: object = {}) => ({
  status: 400,
  body: { _tag: tag, message: "Waiting", path: [], ...extra },
});

const loginLayer = (
  requests: Array<RecordedRequest>,
  written: Array<StoredCredentials>,
  polls: ReadonlyArray<{ readonly status: number; readonly body: unknown }>,
) =>
  Layer.mergeAll(
    fakeHttpClient(requests, (request) =>
      request.path === "/v0/cli/device"
        ? { status: 200, body: DEVICE }
        : (polls[requests.filter(({ path }) => path === "/v0/cli/device/token").length] ?? {
            status: 200,
            body: CREDENTIAL,
          }),
    ),
    testEnvironment(),
    PlainOutputLive,
    testPlatform({ hostname: Effect.succeed("Bruno's MacBook Pro.local") }),
    Layer.succeed(
      CliCredentials,
      CliCredentials.make({
        file: "/home/dev/.config/reintersect/credentials.json",
        read: Effect.succeedNone,
        write: (credentials) => Effect.sync(() => void written.push(credentials)),
        remove: Effect.succeed(true),
      }),
    ),
  );

describe("reintersect login", () => {
  it.effect("shows the code, waits through pending and slow_down, then saves the key", () => {
    const requests: Array<RecordedRequest> = [];
    const written: Array<StoredCredentials> = [];
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      const running = yield* Effect.fork(login.pipe(captureConsole(lines)));

      yield* TestClock.adjust("1 minute");
      yield* Fiber.join(running);

      const polls = requests.filter(({ path }) => path === "/v0/cli/device/token");

      expect(requests[0]).toMatchObject({
        method: "POST",
        path: "/v0/cli/device",
        json: { host: "Bruno-s-MacBook-Pro.local" },
        authorization: undefined,
      });
      expect(polls).toHaveLength(3);
      expect(polls[0]?.json).toStrictEqual({ deviceCode: DEVICE.deviceCode });
      expect(written).toHaveLength(1);
      expect(written[0]).toMatchObject({
        version: 1,
        baseUrl: "https://api.reintersect.com",
        member: CREDENTIAL.member,
        workspace: CREDENTIAL.workspace,
      });
      expect(Redacted.value(written[0]?.apiKey ?? Redacted.make(""))).toBe("rei_minted");
      expect(lines.join("\n")).toContain(DEVICE.verificationUriComplete);
      expect(lines.join("\n")).toContain("BCDF-GHJK");
      expect(lines.join("\n")).toContain("Signed in to Acme as bruno@example.com");
      expect(lines.join("\n")).not.toContain("rei_minted");
    }).pipe(
      Effect.provide(
        loginLayer(requests, written, [
          waiting("ReintersectCliAuthorizationPendingError"),
          waiting("ReintersectCliSlowDownError", { interval: 10 }),
        ]),
      ),
    );
  });

  it.effect("stops when the sign-in is denied", () => {
    const written: Array<StoredCredentials> = [];

    return Effect.gen(function* () {
      const running = yield* Effect.fork(Effect.exit(login.pipe(captureConsole([]))));

      yield* TestClock.adjust("1 minute");

      const exit = yield* Fiber.join(running);

      expect(exit).toStrictEqual(Exit.fail(new CliLoginDeniedError()));
      expect(written).toHaveLength(0);
    }).pipe(Effect.provide(loginLayer([], written, [waiting("ReintersectCliAccessDeniedError")])));
  });

  it("turns any host name into one the API accepts", () => {
    expect(cliHostName("devbox")).toBe("devbox");
    expect(cliHostName("Bruno’s Mac")).toBe("Bruno-s-Mac");
    expect(cliHostName("---")).toBe("computer");
    expect(cliHostName("a".repeat(90))).toHaveLength(63);
  });
});
