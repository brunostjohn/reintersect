import type { ConnectorResourceProvider, Prisma } from "@reintersect/database/generatedClient";
import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { PrismaService } from "@reintersect/database";
import {
  connectViewReferenceKey,
  parseConnectorResourceUrl,
  referenceDetailsOfRecord,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";
import { DbError } from "#errors/index";

const VIEW_RECORD_PROVIDERS: ReadonlyArray<ConnectorResourceProvider> = ["Github", "Linear"];

const VIEW_RECORD_SELECT = {
  provider: true,
  externalRef: true,
  url: true,
  title: true,
  description: true,
  state: true,
  authorLogin: true,
  authorName: true,
  authorAvatarUrl: true,
  externalCreatedAt: true,
  externalUpdatedAt: true,
  details: true,
  syncedAt: true,
} satisfies Prisma.ConnectorResourceSelect;

type ViewRecordDetails = Extract<ExternalReferenceDetails, { provider: "github" | "linear" }>;

export interface ViewRecord {
  readonly externalRef: string;
  readonly details: ViewRecordDetails;
}

const isViewRecordDetails = (details: ExternalReferenceDetails): details is ViewRecordDetails =>
  details.provider === "github" || details.provider === "linear";

const publicDetails = (details: ViewRecordDetails): ViewRecordDetails =>
  Match.value(details).pipe(
    Match.withReturnType<ViewRecordDetails>(),
    Match.when({ provider: "linear", kind: "cycle" }, (cycle) => cycle),
    Match.when({ provider: "github", kind: "repository" }, (repository) => ({
      ...repository,
      description: null,
      readmeExcerpt: null,
    })),
    Match.when({ provider: "github", kind: Match.is("run", "job") }, (run) => ({
      ...run,
      description: null,
      headCommitMessage: null,
    })),
    Match.orElse((other) => ({ ...other, description: null })),
  );

export interface LoadViewRecordsOptions {
  readonly orgId: string;
  readonly references: ReadonlyArray<ExternalReferenceAttrs>;
}

export const loadViewRecords = Effect.fn("connect.view.records")(function* ({
  orgId,
  references,
}: LoadViewRecordsOptions) {
  const db = yield* PrismaService;

  const links = Array.filterMap(references, (attrs) =>
    pipe(
      parseConnectorResourceUrl(attrs.url),
      Option.filter(({ provider }) => Array.contains(VIEW_RECORD_PROVIDERS, provider)),
      Option.map((link) => ({ ...link, key: connectViewReferenceKey(attrs) })),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(links)) return HashMap.empty<string, ViewRecord>();

  const rows = yield* db.connectorResource
    .findMany({
      where: {
        organizationId: orgId,
        provider: { in: [...VIEW_RECORD_PROVIDERS] },
        restricted: false,
        goneAt: null,
        OR: [
          { externalRef: { in: Array.dedupe(Array.map(links, ({ externalRef }) => externalRef)) } },
          { url: { in: Array.dedupe(Array.map(links, ({ url }) => url)) } },
        ],
      },
      orderBy: { updatedAt: "desc" },
      select: VIEW_RECORD_SELECT,
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared references" })));
  const records = Array.filterMap(rows, (row) =>
    Option.map(Option.filter(referenceDetailsOfRecord(row), isViewRecordDetails), (details) => ({
      row,
      details: publicDetails(details),
    })),
  );

  return HashMap.fromIterable(
    Array.filterMap(links, ({ key, externalRef, url }) =>
      pipe(
        Array.findFirst(records, ({ row }) => row.externalRef === externalRef),
        Option.orElse(() => Array.findFirst(records, ({ row }) => row.url === url)),
        Option.map(({ details }) => [key, { externalRef, details } satisfies ViewRecord] as const),
      ),
    ),
  );
});
