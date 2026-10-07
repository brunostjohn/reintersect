import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Predicate } from "effect";

type Row = Readonly<Record<string, unknown>>;

type Where = Readonly<Record<string, unknown>>;

interface ManyArgs {
  readonly where: Where;
  readonly data: Row;
}

interface PeerSelectArgs {
  readonly where: Where;
  readonly select: {
    readonly connection: { readonly select: { readonly peers: { readonly where: Where } } };
  };
}

interface CreateManyArgs {
  readonly data: ReadonlyArray<Row>;
  readonly skipDuplicates?: boolean;
}

export interface ChatSeed {
  readonly peers?: ReadonlyArray<Row>;
  readonly installations?: ReadonlyArray<Row>;
}

const matchesValue = (value: unknown, condition: unknown) => {
  if (!Predicate.isRecord(condition)) return value === condition;

  const within = condition.in;
  const excluded = condition.not;

  return (
    (!Array.isArray(within) || Array.contains(within, value)) &&
    (excluded === undefined || value !== excluded)
  );
};

const matches = (row: Row, where: Where) =>
  Object.entries(where).every(([key, condition]) => matchesValue(row[key], condition));

export const makeChatTestDatabase = ({ peers = [], installations = [] }: ChatSeed = {}) => {
  const state = {
    peers: Array.map(peers, (peer) => ({ ...peer })),
    installations: Array.map(installations, (installation) => ({ ...installation })),
    secrets: Array.map(installations, ({ id }) => ({ installationId: id })),
    events: [] as Array<Row>,
    deliveries: [] as Array<Row>,
  };

  const updateMany = (rows: Array<Row>, { where, data }: ManyArgs) =>
    Effect.sync(() => {
      const count = Array.filter(rows, (row) => matches(row, where)).length;
      const next = Array.map(rows, (row) => (matches(row, where) ? { ...row, ...data } : row));

      rows.splice(0, rows.length, ...next);

      return { count };
    });

  const prisma = {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
    teamConnectionPeer: {
      findFirst: ({ where }: { readonly where: Where }) =>
        Effect.sync(() => state.peers.find((peer) => matches(peer, where)) ?? null),
      findMany: ({ where, select }: PeerSelectArgs) =>
        Effect.sync(() =>
          Array.map(
            Array.filter(state.peers, (peer) => matches(peer, where)),
            (peer) => ({
              id: peer.id,
              connectionId: peer.connectionId,
              connection: {
                peers: Array.map(
                  Array.filter(
                    state.peers,
                    (other) =>
                      other.connectionId === peer.connectionId &&
                      matches(other, select.connection.select.peers.where),
                  ),
                  ({ id }) => ({ id }),
                ),
              },
            }),
          ),
        ),
      updateMany: (args: ManyArgs) => updateMany(state.peers, args),
    },
    connectChatInstallation: {
      updateMany: (args: ManyArgs) => updateMany(state.installations, args),
    },
    connectChatInstallationSecret: {
      deleteMany: ({ where }: { readonly where: Where }) =>
        Effect.sync(() => {
          const kept = Array.filter(state.secrets, (secret) => !matches(secret, where));
          const count = state.secrets.length - kept.length;

          state.secrets.splice(0, state.secrets.length, ...kept);

          return { count };
        }),
    },
    connectChatEvent: {
      createMany: ({ data, skipDuplicates }: CreateManyArgs) =>
        Effect.sync(() => {
          const fresh = Array.filter(
            data,
            (row) => !(skipDuplicates && state.events.some((event) => event.id === row.id)),
          );

          state.events.push(...fresh);

          return { count: fresh.length };
        }),
    },
    connectDelivery: {
      createMany: ({ data }: CreateManyArgs) =>
        Effect.sync(() => {
          state.deliveries.push(...data);

          return { count: data.length };
        }),
    },
  };

  return { layer: Layer.succeed(PrismaService, prisma as never), state };
};
