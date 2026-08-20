import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Cause, ConfigProvider, Effect, Exit, Layer, Option, Ref, Schema } from "effect";
import { ComposioConnectedAccountsCause, ComposioError } from "#errors/index";
import { Composio } from "#services/composio/index";
import { linkComposioAccountForConnection } from "#services/integrations/composioSync";

const CONFIG = ConfigProvider.fromMap(new Map([["COMPOSIO_GITHUB_AUTH_CONFIG_ID", "ac_github"]]));

const MEMBER_ID = "mbr_link";
const CONNECTION_ID = "conn_link";
const CONNECTED_ACCOUNT_ID = "ca_initiated";

class ConnectionRowVanished extends Schema.TaggedError<ConnectionRowVanished>()(
  "ConnectionRowVanished",
  {},
) {}

const initiateRefusal = new ComposioError({
  cause: new ComposioConnectedAccountsCause({
    message: "Failed to initiate connected account",
    operation: "connectedAccounts.initiate",
    originalError: Option.none(),
  }),
});

interface Recorder {
  readonly linked: Ref.Ref<ReadonlyArray<string>>;
  readonly deleted: Ref.Ref<ReadonlyArray<string>>;
}

const makeRecorder = Effect.all({
  linked: Ref.make<ReadonlyArray<string>>([]),
  deleted: Ref.make<ReadonlyArray<string>>([]),
});

const composioLayer = ({ deleted }: Recorder, initiates: boolean) =>
  Layer.succeed(Composio, {
    connectedAccounts: {
      initiate: () =>
        initiates ? Effect.succeed({ id: CONNECTED_ACCOUNT_ID }) : Effect.fail(initiateRefusal),
      delete: (composioConnectedAccountId: string) =>
        Ref.update(deleted, (ids) => [...ids, composioConnectedAccountId]).pipe(Effect.as({})),
    },
  } as unknown as Composio);

const prismaLayer = ({ linked }: Recorder, records: boolean) =>
  Layer.succeed(PrismaService, {
    integrationConnection: {
      update: ({ data }: { data: { composioConnectedAccountId: string } }) =>
        records
          ? Ref.update(linked, (ids) => [...ids, data.composioConnectedAccountId]).pipe(
              Effect.as({ id: CONNECTION_ID }),
            )
          : Effect.fail(new ConnectionRowVanished()),
    },
  } as unknown as PrismaService);

interface RunOptions {
  readonly recorder: Recorder;
  readonly initiates?: boolean;
  readonly records?: boolean;
}

const run = ({ recorder, initiates = true, records = true }: RunOptions) =>
  linkComposioAccountForConnection({
    memberId: MEMBER_ID,
    provider: "Github",
    connectionId: CONNECTION_ID,
    accessToken: "ghu_live",
  }).pipe(
    Effect.provide(
      Layer.mergeAll(composioLayer(recorder, initiates), prismaLayer(recorder, records)),
    ),
    Effect.withConfigProvider(CONFIG),
  );

describe("linkComposioAccountForConnection", () => {
  it.effect("stores the connected account it just created against the connection", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      yield* run({ recorder });

      expect(yield* Ref.get(recorder.linked)).toStrictEqual([CONNECTED_ACCOUNT_ID]);
      expect(yield* Ref.get(recorder.deleted)).toStrictEqual([]);
    }),
  );

  it.effect("unlinks the connected account it cannot record instead of orphaning it", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      const exit = yield* run({ recorder, records: false }).pipe(Effect.exit);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(yield* Ref.get(recorder.deleted)).toStrictEqual([CONNECTED_ACCOUNT_ID]);
      expect(yield* Ref.get(recorder.linked)).toStrictEqual([]);
    }),
  );

  it.effect("surfaces a refused link to the caller without deleting anything", () =>
    Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      const exit = yield* run({ recorder, initiates: false }).pipe(Effect.exit);

      expect(
        Option.getOrNull(
          Option.map(
            Exit.isFailure(exit) ? Cause.failureOption(exit.cause) : Option.none(),
            (error) => error._tag,
          ),
        ),
      ).toBe("ComposioError");
      expect(yield* Ref.get(recorder.deleted)).toStrictEqual([]);
      expect(yield* Ref.get(recorder.linked)).toStrictEqual([]);
    }),
  );
});
