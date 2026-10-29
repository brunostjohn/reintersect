import type { PrismaService } from "@reintersect/database";
import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type {
  ReintersectAppObjectSearchResult,
  ReintersectSearchAppInstall,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import { LIVE_APP_INSTALL_STATUSES } from "@reintersect/effect/services";
import { untrustedContent } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, String, Tuple } from "effect";
import { Audience, callerChatReaders, sharedRepliesOnly, ToolAudience } from "#ai/tools/audience";
import { excerpt } from "#services/reintersectSearch/format";

export const makeSearchAppInstallsLoader = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.loadAppInstalls")(function* (subject: ReintersectSearchSubject) {
    const audience = yield* ToolAudience;
    const readers = yield* callerChatReaders;
    const connectedCircle = yield* sharedRepliesOnly;

    if (connectedCircle) return Array.empty<ReintersectSearchAppInstall>();

    const devInstalls =
      Audience.$is("Caller")(audience) && Option.isNone(readers)
        ? [{ kind: "DevMember" as const, memberId: subject.memberId }]
        : [];
    const installs = yield* db.appInstall.findMany({
      where: {
        organizationId: subject.orgId,
        status: { in: [...LIVE_APP_INSTALL_STATUSES] },
        app: { archivedAt: null },
        OR: [{ kind: "Workspace" as const }, ...devInstalls],
      },
      select: { id: true, appId: true, app: { select: { name: true } } },
    });

    return Array.map(
      installs,
      ({ id, appId, app }): ReintersectSearchAppInstall => ({
        appId,
        appName: app.name,
        installId: id,
      }),
    );
  });

interface AppObjectResultsOptions {
  readonly appInstalls: ReadonlyArray<ReintersectSearchAppInstall>;
  readonly hits: ReadonlyArray<IndexedSearchHit>;
}

const fromApp = (install: ReintersectSearchAppInstall) => (text: string) =>
  untrustedContent({ source: install.appName, text });

export const appObjectResultsById = ({ appInstalls, hits }: AppObjectResultsOptions) => {
  const installs = HashMap.fromIterable(
    Array.map(appInstalls, (install) => Tuple.make(install.installId, install)),
  );

  return pipe(
    hits,
    Array.filter((hit) => hit._federation.indexUid === "appObjects"),
    Array.filterMap((hit) =>
      Option.map(
        Option.all({
          install: Option.flatMap(Option.fromNullable(hit.installId), (installId) =>
            HashMap.get(installs, installId),
          ),
          externalId: Option.fromNullable(hit.externalId),
          objectKind: Option.fromNullable(hit.kind),
          title: Option.fromNullable(hit.title),
          url: Option.fromNullable(hit.url),
        }),
        ({ install, externalId, objectKind, title, url }) =>
          Tuple.make(hit.id, {
            kind: "appObject" as const,
            appId: install.appId,
            appName: install.appName,
            excerpt: pipe(
              Option.liftPredicate(excerpt(hit._formatted?.body), String.isNonEmpty),
              Option.map(fromApp(install)),
              Option.getOrElse(() => ""),
            ),
            externalId,
            id: hit.id,
            objectKind,
            subtitle: pipe(
              Option.fromNullable(hit.subtitle),
              Option.filter(String.isNonEmpty),
              Option.map(fromApp(install)),
              Option.getOrNull,
            ),
            title: fromApp(install)(title),
            url,
          } satisfies ReintersectAppObjectSearchResult),
      ),
    ),
    HashMap.fromIterable,
  );
};
