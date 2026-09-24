import type { AgentCodingSessionHost } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Order, pipe, Record } from "effect";
import { CODING_SESSION_HOSTS } from "#schema/index";

const REPOSITORY_LIMIT = 20;

interface HostRow {
  readonly host: AgentCodingSessionHost;
  readonly repositoryFullName: string | null;
  readonly _count: { readonly _all: number };
  readonly _max: { readonly lastEventAt: Date | null };
}

interface RepositoryScopedRow {
  readonly repositoryId: string | null;
}

const lastEventOf = (row: HostRow) => row._max.lastEventAt?.getTime() ?? 0;

const bySessionCount = Order.reverse(
  Order.mapInput(Order.number, (row: { readonly sessionCount: number }) => row.sessionCount),
);

const byLastActivity = Order.reverse(
  Order.mapInput(Order.number, (row: { readonly lastActivityAt: number }) => row.lastActivityAt),
);

const tally = (rows: ReadonlyArray<RepositoryScopedRow>) =>
  Record.map(
    Array.groupBy(rows, (row) => row.repositoryId ?? ""),
    (group) => group.length,
  );

const hostCounts = (rows: ReadonlyArray<HostRow>) =>
  pipe(
    CODING_SESSION_HOSTS,
    Array.filterMap((host) => {
      const sessionCount = Array.reduce(rows, 0, (total, row) =>
        row.host === host ? total + row._count._all : total,
      );

      return sessionCount === 0 ? Option.none() : Option.some({ host, sessionCount });
    }),
    Array.sort(bySessionCount),
  );

interface RepositoryRowOptions {
  readonly repositoryId: string;
  readonly rows: Array.NonEmptyReadonlyArray<HostRow>;
  readonly branches: Record.ReadonlyRecord<string, number>;
  readonly contributors: Record.ReadonlyRecord<string, number>;
}

const repositoryRow = ({ repositoryId, rows, branches, contributors }: RepositoryRowOptions) => {
  const newest = Array.max(rows, Order.mapInput(Order.number, lastEventOf));

  return Option.map(Option.fromNullable(newest.repositoryFullName), (fullName) => ({
    repositoryId,
    fullName,
    branchCount: branches[repositoryId] ?? 0,
    sessionCount: Array.reduce(rows, 0, (total, row) => total + row._count._all),
    contributorCount: contributors[repositoryId] ?? 0,
    lastActivityAt: lastEventOf(newest),
    hosts: hostCounts(rows),
  }));
};

export const workspaceCodingMemory = Effect.fn("memory.workspaceCodingMemory")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const named = { organizationId, repositoryId: { not: null }, repositoryFullName: { not: null } };

  const [hostRows, branchRows, contributorRows, sessionMembers, memoryAuthors] = yield* Effect.all(
    [
      db.agentCodingSession.groupBy({
        by: ["repositoryId", "repositoryFullName", "host"],
        where: named,
        _count: { _all: true },
        _max: { lastEventAt: true },
      }),
      db.agentCodingSession.groupBy({
        by: ["repositoryId", "branch"],
        where: { ...named, branch: { not: null } },
      }),
      db.agentCodingSession.groupBy({ by: ["repositoryId", "memberId"], where: named }),
      db.agentCodingSession.groupBy({
        by: ["memberId"],
        where: { organizationId },
        _count: { _all: true },
      }),
      db.agentMemoryProvenance.groupBy({
        by: ["authorMemberId"],
        where: { authorMemberId: { not: null }, memory: { organizationId } },
      }),
    ],
    { concurrency: 5 },
  );

  const branches = tally(branchRows);
  const contributors = tally(contributorRows);
  const repositories = pipe(
    Record.toEntries(Array.groupBy(hostRows, (row) => row.repositoryId ?? "")),
    Array.filterMap(([repositoryId, rows]) =>
      repositoryRow({ repositoryId, rows, branches, contributors }),
    ),
    Array.sort(byLastActivity),
  );
  const people = HashSet.fromIterable([
    ...Array.map(sessionMembers, (row) => row.memberId),
    ...Array.filterMap(memoryAuthors, (row) => Option.fromNullable(row.authorMemberId)),
  ]);
  const totals = {
    contributorCount: HashSet.size(people),
    repositoryCount: repositories.length,
    sessionCount: Array.reduce(sessionMembers, 0, (total, row) => total + row._count._all),
  };

  yield* Effect.annotateCurrentSpan(totals);

  return { enabled: true, repositories: Array.take(repositories, REPOSITORY_LIMIT), totals };
});
