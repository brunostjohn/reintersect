import type { CliApprovedCredential, CliDeviceRecord } from "./schemas";
import {
  ReintersectCliAccessDeniedError,
  ReintersectCliAuthorizationPendingError,
  ReintersectCliDeviceCodeExpiredError,
  ReintersectCliSlowDownError,
} from "@reintersect/api/apps";
import { AnalyticsService } from "@reintersect/effect/services";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Clock, Effect, Match, Option } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { CLI_DEVICE_POLL_INTERVAL_SECONDS, CLI_DEVICE_SLOW_DOWN_SECONDS } from "./constants";
import {
  consumeCliDevice,
  readCliDevice,
  readCliDeviceDecision,
  readCliDevicePoll,
  writeCliDevicePoll,
} from "./deviceStore";
import { openCliApiKey } from "./sealing";

interface CliDeviceEntry {
  readonly deviceHash: string;
  readonly record: CliDeviceRecord;
}

interface DeliverCliCredentialOptions extends CliDeviceEntry {
  readonly credential: CliApprovedCredential;
}

const expired = () =>
  new ReintersectCliDeviceCodeExpiredError(
    reintersectApiErrorFields("This sign-in code expired. Run reintersect login again."),
  );

const pacePendingDevice = Effect.fn("cli.device.pacePending")(function* ({
  deviceHash,
  record,
}: CliDeviceEntry) {
  const nowMs = yield* Clock.currentTimeMillis;
  const previous = yield* readCliDevicePoll(deviceHash);
  const tooSoon = Option.exists(
    previous,
    (poll) => nowMs - poll.lastPolledAt < poll.interval * 1000,
  );
  const interval = Option.match(previous, {
    onNone: () => CLI_DEVICE_POLL_INTERVAL_SECONDS,
    onSome: (poll) => poll.interval + (tooSoon ? CLI_DEVICE_SLOW_DOWN_SECONDS : 0),
  });

  yield* writeCliDevicePoll({ deviceHash, record, poll: { lastPolledAt: nowMs, interval } });

  if (tooSoon) {
    return yield* new ReintersectCliSlowDownError({
      ...reintersectApiErrorFields(`Poll at most every ${interval} seconds.`),
      interval,
    });
  }

  return yield* new ReintersectCliAuthorizationPendingError(
    reintersectApiErrorFields("Waiting for approval in the browser."),
  );
});

const deliverCliCredential = Effect.fn("cli.device.deliver")(function* ({
  deviceHash,
  record,
  credential,
}: DeliverCliCredentialOptions) {
  const analytics = yield* AnalyticsService;

  const claimed = yield* consumeCliDevice({ deviceHash, record });

  if (!claimed) return yield* expired();

  const apiKey = yield* openCliApiKey({ deviceHash, envelope: credential.sealedApiKey });

  yield* analytics
    .forSubject({
      memberId: credential.member.id,
      orgId: credential.workspace.id,
      userId: credential.userId,
    })
    .capture("cli_login_completed", { api_key_id: credential.apiKeyId });

  return {
    apiKey,
    expiresAt: credential.expiresAt,
    member: credential.member,
    workspace: credential.workspace,
  };
});

export const pollCliDevice = Effect.fn("cli.device.poll")(function* (deviceCode: string) {
  const deviceHash = hashSecret(deviceCode);
  const record = yield* readCliDevice(deviceHash).pipe(
    Effect.flatMap(Option.match({ onNone: () => Effect.fail(expired()), onSome: Effect.succeed })),
  );
  const decision = yield* readCliDeviceDecision(deviceHash);
  const entry = { deviceHash, record };

  return yield* Option.match(decision, {
    onNone: () => pacePendingDevice(entry),
    onSome: Match.valueTags({
      Approving: () => pacePendingDevice(entry),
      Approved: ({ credential }) => deliverCliCredential({ ...entry, credential }),
      Denied: () =>
        consumeCliDevice(entry).pipe(
          Effect.zipRight(
            Effect.fail(
              new ReintersectCliAccessDeniedError(
                reintersectApiErrorFields("The sign-in was denied in the browser."),
              ),
            ),
          ),
        ),
    }),
  });
});
