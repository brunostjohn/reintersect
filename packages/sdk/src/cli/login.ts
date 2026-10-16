import type { CliClient, CliConnection } from "./client";
import {
  REINTERSECT_CLI_HOST_PATTERN,
  type ReintersectCliDeviceSchema,
} from "@reintersect/api/apps";
import { Duration, Effect, Option, Ref, Schedule } from "effect";
import { CliOutput } from "#cli/ui/output";
import { requestedOrigin } from "./auth";
import { makeCliClient, toRequestFailure, withRequestFailures } from "./client";
import { LOGIN_POLL_JITTER } from "./constants";
import { CliCredentials } from "./credentials";
import { CliLoginDeniedError, CliLoginExpiredError } from "./errors";
import { NodePlatform } from "./nodePlatform";

type CliDevice = typeof ReintersectCliDeviceSchema.Type;

interface WaitingError {
  readonly _tag: string;
}

const FALLBACK_HOST = "computer";

const WAITING_TAGS = ["ReintersectCliAuthorizationPendingError", "ReintersectCliSlowDownError"];

const isWaiting = ({ _tag }: WaitingError) => WAITING_TAGS.includes(_tag);

export const cliHostName = (hostname: string) => {
  const cleaned = hostname
    .replace(/[^A-Za-z0-9._-]+/gu, "-")
    .replace(/^[^A-Za-z0-9]+/u, "")
    .slice(0, 63);

  return REINTERSECT_CLI_HOST_PATTERN.test(cleaned) ? cleaned : FALLBACK_HOST;
};

const awaitApproval = (client: CliClient, connection: CliConnection, device: CliDevice) =>
  Effect.gen(function* () {
    const interval = yield* Ref.make(device.interval);
    const schedule = Schedule.recurWhile(isWaiting).pipe(
      Schedule.addDelayEffect(() => Ref.get(interval).pipe(Effect.map(Duration.seconds))),
      Schedule.jitteredWith(LOGIN_POLL_JITTER),
      Schedule.upTo(Duration.seconds(device.expiresIn)),
    );

    return yield* client.cli.pollDevice({ payload: { deviceCode: device.deviceCode } }).pipe(
      Effect.tapErrorTag("ReintersectCliSlowDownError", (slowDown) =>
        Ref.set(interval, slowDown.interval),
      ),
      Effect.retry(schedule),
      Effect.catchTags({
        ReintersectCliAuthorizationPendingError: () => Effect.fail(new CliLoginExpiredError()),
        ReintersectCliSlowDownError: () => Effect.fail(new CliLoginExpiredError()),
        ReintersectCliDeviceCodeExpiredError: () => Effect.fail(new CliLoginExpiredError()),
        ReintersectCliAccessDeniedError: () => Effect.fail(new CliLoginDeniedError()),
      }),
      withRequestFailures(connection),
      toRequestFailure,
    );
  });

export const login = Effect.gen(function* () {
  const platform = yield* NodePlatform;
  const credentials = yield* CliCredentials;
  const output = yield* CliOutput;

  const baseUrl = yield* requestedOrigin;
  const connection = { baseUrl, apiKey: Option.none() };
  const client = yield* makeCliClient(connection);
  const host = cliHostName(yield* platform.hostname);
  const device = yield* client.cli
    .startDevice({ payload: { host } })
    .pipe(withRequestFailures(connection), toRequestFailure);
  const credential = yield* output.login(
    { userCode: device.userCode, verificationUri: device.verificationUriComplete },
    awaitApproval(client, connection, device),
  );

  yield* credentials.write({ version: 1, baseUrl, ...credential });
  yield* output.signedIn({
    workspace: credential.workspace.name,
    email: credential.member.email,
    file: credentials.file,
  });
});
