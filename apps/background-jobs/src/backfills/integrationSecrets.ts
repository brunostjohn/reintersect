import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationSecretColumns, IntegrationSecretTier } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { isSealedSecret, sealIntegrationSecrets } from "@reintersect/effect/services";
import { Array, Effect, Number, Option, Predicate } from "effect";

const SECRET_BATCH_SIZE = 100;

interface SecretRow {
  readonly id: string;
  readonly ownerId: string;
  readonly columns: IntegrationSecretColumns;
}

interface SweepOptions<Row extends SecretRow, E, R> {
  readonly apply: boolean;
  readonly table: string;
  readonly tier: IntegrationSecretTier;
  readonly provider: IntegrationProvider;
  readonly page: (after: Option.Option<string>) => Effect.Effect<ReadonlyArray<Row>, E, R>;
  readonly write: (
    row: Row,
    sealed: Row["columns"],
  ) => Effect.Effect<{ readonly count: number }, E, R>;
}

const holdsPlaintext = ({ accessToken, refreshToken, webhookSecret }: IntegrationSecretColumns) =>
  Array.some(
    [accessToken, refreshToken, webhookSecret],
    (value) => Predicate.isString(value) && !isSealedSecret(value),
  );

const afterId = (cursor: Option.Option<string>) =>
  Option.match(cursor, { onNone: () => undefined, onSome: (gt) => ({ gt }) });

const sweep = <Row extends SecretRow, E, R>({
  apply,
  table,
  tier,
  provider,
  page,
  write,
}: SweepOptions<Row, E, R>) =>
  Effect.iterate(
    {
      cursor: Option.none<string>(),
      done: false,
      scanned: 0,
      plaintext: 0,
      sealed: 0,
      raced: 0,
    },
    {
      while: ({ done }) => !done,
      body: (state) =>
        Effect.gen(function* () {
          const rows = yield* page(state.cursor);
          const plaintext = Array.filter(rows, (row) => holdsPlaintext(row.columns));
          const written = yield* Effect.forEach(apply ? plaintext : [], (row) =>
            sealIntegrationSecrets({ tier, ownerId: row.ownerId, provider }, row.columns).pipe(
              Effect.flatMap((columns) => write(row, columns)),
              Effect.map(({ count }) => count),
            ),
          );
          const sealed = Number.sumAll(written);
          const progress = {
            cursor: Option.map(Array.last(rows), (row) => row.id),
            done: rows.length < SECRET_BATCH_SIZE,
            scanned: state.scanned + rows.length,
            plaintext: state.plaintext + plaintext.length,
            sealed: state.sealed + sealed,
            raced: state.raced + written.length - sealed,
          };

          yield* Effect.logInfo("Integration secret backfill progress", {
            table,
            apply,
            scanned: progress.scanned,
            plaintext: progress.plaintext,
            sealed: progress.sealed,
            raced: progress.raced,
          });

          return progress;
        }),
    },
  ).pipe(
    Effect.map(({ scanned, plaintext, sealed, raced }) => ({ scanned, plaintext, sealed, raced })),
  );

interface BackfillIntegrationSecretsOptions {
  readonly apply: boolean;
}

export const backfillIntegrationSecrets = Effect.fn("integrationSecretsBackfill.run")(function* ({
  apply,
}: BackfillIntegrationSecretsOptions) {
  const db = yield* PrismaService;

  const workspaceGithub = yield* sweep({
    apply,
    table: "WorkspaceGithubIntegrationAuth",
    tier: "workspace",
    provider: "Github",
    page: (cursor) =>
      db.workspaceGithubIntegrationAuth
        .findMany({
          where: { id: afterId(cursor) },
          orderBy: { id: "asc" },
          take: SECRET_BATCH_SIZE,
          select: {
            id: true,
            accessToken: true,
            integration: { select: { organizationId: true } },
          },
        })
        .pipe(
          Effect.map(
            Array.map((row) => ({
              id: row.id,
              ownerId: row.integration.organizationId,
              columns: { accessToken: row.accessToken },
            })),
          ),
        ),
    write: (row, sealed) =>
      db.workspaceGithubIntegrationAuth.updateMany({
        where: { id: row.id, accessToken: row.columns.accessToken },
        data: { accessToken: sealed.accessToken },
      }),
  });
  const workspaceLinear = yield* sweep({
    apply,
    table: "WorkspaceLinearIntegrationAuth",
    tier: "workspace",
    provider: "Linear",
    page: (cursor) =>
      db.workspaceLinearIntegrationAuth
        .findMany({
          where: { id: afterId(cursor) },
          orderBy: { id: "asc" },
          take: SECRET_BATCH_SIZE,
          select: {
            id: true,
            accessToken: true,
            refreshToken: true,
            integration: { select: { organizationId: true } },
          },
        })
        .pipe(
          Effect.map(
            Array.map((row) => ({
              id: row.id,
              ownerId: row.integration.organizationId,
              columns: { accessToken: row.accessToken, refreshToken: row.refreshToken },
            })),
          ),
        ),
    write: (row, sealed) =>
      db.workspaceLinearIntegrationAuth.updateMany({
        where: {
          id: row.id,
          accessToken: row.columns.accessToken,
          refreshToken: row.columns.refreshToken,
        },
        data: { accessToken: sealed.accessToken, refreshToken: sealed.refreshToken },
      }),
  });
  const workspaceGranola = yield* sweep({
    apply,
    table: "WorkspaceGranolaIntegrationAuth",
    tier: "workspace",
    provider: "Granola",
    page: (cursor) =>
      db.workspaceGranolaIntegrationAuth
        .findMany({
          where: { id: afterId(cursor) },
          orderBy: { id: "asc" },
          take: SECRET_BATCH_SIZE,
          select: {
            id: true,
            accessToken: true,
            webhookSecret: true,
            integration: { select: { organizationId: true } },
          },
        })
        .pipe(
          Effect.map(
            Array.map((row) => ({
              id: row.id,
              ownerId: row.integration.organizationId,
              columns: { accessToken: row.accessToken, webhookSecret: row.webhookSecret },
            })),
          ),
        ),
    write: (row, sealed) =>
      db.workspaceGranolaIntegrationAuth.updateMany({
        where: {
          id: row.id,
          accessToken: row.columns.accessToken,
          webhookSecret: row.columns.webhookSecret,
        },
        data: { accessToken: sealed.accessToken, webhookSecret: sealed.webhookSecret },
      }),
  });
  const memberGithub = yield* sweep({
    apply,
    table: "GithubIntegrationAuth",
    tier: "member",
    provider: "Github",
    page: (cursor) =>
      db.githubIntegrationAuth
        .findMany({
          where: { id: afterId(cursor) },
          orderBy: { id: "asc" },
          take: SECRET_BATCH_SIZE,
          select: {
            id: true,
            accessToken: true,
            refreshToken: true,
            connection: { select: { memberId: true } },
          },
        })
        .pipe(
          Effect.map(
            Array.map((row) => ({
              id: row.id,
              ownerId: row.connection.memberId,
              columns: { accessToken: row.accessToken, refreshToken: row.refreshToken },
            })),
          ),
        ),
    write: (row, sealed) =>
      db.githubIntegrationAuth.updateMany({
        where: {
          id: row.id,
          accessToken: row.columns.accessToken,
          refreshToken: row.columns.refreshToken,
        },
        data: { accessToken: sealed.accessToken, refreshToken: sealed.refreshToken },
      }),
  });
  const memberLinear = yield* sweep({
    apply,
    table: "LinearIntegrationAuth",
    tier: "member",
    provider: "Linear",
    page: (cursor) =>
      db.linearIntegrationAuth
        .findMany({
          where: { id: afterId(cursor) },
          orderBy: { id: "asc" },
          take: SECRET_BATCH_SIZE,
          select: {
            id: true,
            accessToken: true,
            refreshToken: true,
            connection: { select: { memberId: true } },
          },
        })
        .pipe(
          Effect.map(
            Array.map((row) => ({
              id: row.id,
              ownerId: row.connection.memberId,
              columns: { accessToken: row.accessToken, refreshToken: row.refreshToken },
            })),
          ),
        ),
    write: (row, sealed) =>
      db.linearIntegrationAuth.updateMany({
        where: {
          id: row.id,
          accessToken: row.columns.accessToken,
          refreshToken: row.columns.refreshToken,
        },
        data: { accessToken: sealed.accessToken, refreshToken: sealed.refreshToken },
      }),
  });

  return { apply, workspaceGithub, workspaceLinear, workspaceGranola, memberGithub, memberLinear };
});
