import type { ConsentContext } from "#apps/install/types";
import type { AppPublishRequestView } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { decodeStoredManifest } from "#apps/install/versions";
import {
  addedConsentAccess,
  consentAccessOf,
  consentAppOf,
  loadVerifiedDomains,
} from "#apps/install/view";
import { dbFailure } from "#apps/registry/access";
import { AppPublishRequestNotFoundError } from "./errors";
import { baselineVersion, missingProductionEnv, personName, workspaceInstallOf } from "./viewData";

export interface LoadPublishRequestOptions {
  readonly requestId: string;
  readonly consent: ConsentContext;
}

const STATUS_TO_WIRE = {
  Pending: "pending",
  Approved: "approved",
  Declined: "declined",
  Superseded: "superseded",
} as const;

const EMPTY_ACCESS = {
  scopes: [],
  events: [],
  egressHosts: [],
  domains: [],
  mcpUrl: null,
  blocks: [],
  actions: [],
  references: [],
  messageActions: [],
};

const REQUEST_SELECT = {
  id: true,
  status: true,
  createdAt: true,
  decidedAt: true,
  decidedByMemberId: true,
  requestedByMemberId: true,
  publishedVersionId: true,
  version: {
    select: {
      id: true,
      number: true,
      status: true,
      manifest: true,
      bundleSha: true,
      compatDate: true,
    },
  },
  app: {
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      iconAssetId: true,
      hosting: true,
      distribution: true,
      organizationId: true,
      ownerMemberId: true,
      organization: { select: { name: true } },
    },
  },
} as const;

export const publishRequestStatusOf = (status: keyof typeof STATUS_TO_WIRE) =>
  STATUS_TO_WIRE[status];

export const loadPublishRequest = Effect.fn("apps.publishRequests.load")(function* ({
  requestId,
  consent,
}: LoadPublishRequestOptions) {
  const db = yield* PrismaService;

  const request = yield* db.appPublishRequest
    .findFirst({
      where: { id: requestId, organizationId: consent.current.org.id, app: { archivedAt: null } },
      select: REQUEST_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the publish request")));
  const visible = Option.filter(
    Option.fromNullable(request),
    ({ requestedByMemberId }) =>
      consent.manager || requestedByMemberId === consent.current.member.id,
  );

  if (Option.isNone(visible)) return yield* new AppPublishRequestNotFoundError({ requestId });

  return visible.value;
});

export type LoadedPublishRequest = Effect.Effect.Success<ReturnType<typeof loadPublishRequest>>;

export const publishRequestView = Effect.fn("apps.publishRequests.view")(function* (
  request: LoadedPublishRequest,
  consent: ConsentContext,
) {
  const manifest = yield* decodeStoredManifest(request.version.manifest);
  const baseline = yield* baselineVersion(request);
  const verifiedDomains = yield* loadVerifiedDomains(request.app.id);
  const access = consentAccessOf({ manifest, verifiedDomains });
  const previous = yield* Option.match(baseline, {
    onNone: () => Effect.succeed(EMPTY_ACCESS),
    onSome: (version) =>
      decodeStoredManifest(version.manifest).pipe(
        Effect.map((stored) => consentAccessOf({ manifest: stored, verifiedDomains })),
      ),
  });
  const requester = yield* personName(request.requestedByMemberId);
  const decidedBy = yield* Effect.transposeOption(
    Option.map(Option.fromNullable(request.decidedByMemberId), personName),
  );
  const publishedVersion = yield* Effect.transposeOption(
    Option.map(Option.fromNullable(request.publishedVersionId), (id) =>
      PrismaService.pipe(
        Effect.flatMap((db) =>
          db.appVersion.findUnique({ where: { id }, select: { number: true } }),
        ),
        Effect.mapError(dbFailure("Failed to load the published version")),
      ),
    ),
  );
  const missingEnv = yield* missingProductionEnv(
    request,
    Array.filterMap(manifest.env, ({ key, required }) =>
      required ? Option.some(key) : Option.none(),
    ),
  );
  const install = yield* workspaceInstallOf(request);
  const status = publishRequestStatusOf(request.status);

  return {
    requestId: request.id,
    status,
    createdAt: request.createdAt,
    app: consentAppOf(request.app, consent.current.org.id),
    version: {
      id: request.version.id,
      number: request.version.number,
      playgroundUrl: `${appUrl}/dev/${request.app.id}?version=${request.version.id}`,
    },
    published: Option.match(baseline, {
      onNone: () => null,
      onSome: ({ id, number }) => ({ id, number }),
    }),
    requester,
    decision: Option.match(
      Option.all({ by: decidedBy, at: Option.fromNullable(request.decidedAt) }),
      {
        onNone: () => null,
        onSome: ({ by, at }) => ({
          by,
          at,
          publishedVersionNumber: Option.match(
            Option.flatMap(publishedVersion, Option.fromNullable),
            {
              onNone: () => null,
              onSome: ({ number }) => number,
            },
          ),
        }),
      },
    ),
    access,
    added: addedConsentAccess(previous, access),
    removed: addedConsentAccess(access, previous),
    installConfig: manifest.installConfig ?? null,
    configuredKeys: install.configuredKeys,
    missingEnv,
    workspaceInstall: install.status,
    canDecide: consent.manager && status === "pending",
  } satisfies AppPublishRequestView;
});
