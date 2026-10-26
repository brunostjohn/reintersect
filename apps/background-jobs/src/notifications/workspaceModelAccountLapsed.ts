import type { CreatedNotificationRow } from "#lib/notifications/index";
import type { PoolAccountLapse } from "#modelPool/types";
import { m } from "@reintersect/copy/messages";
import { type Prisma, PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, pipe, Schema } from "effect";
import { modelAccountLapsedSignals } from "#activity/signals/integrations";
import { createNotification } from "#lib/notifications/index";
import { poolLapseDay, poolLapseKey } from "#modelPool/config";

const WORKFLOW = "workspace-model-account-lapsed";

const TAGS = ["agents"];

const WORKSPACE_ADMIN_ROLES = ["owner", "admin"];

const WorkspaceModelAccountLapsedPayload = Schema.Struct({
  organizationId: Schema.String,
  authId: Schema.String,
  lapsedOn: Schema.String,
});

type WorkspaceModelAccountLapsedPayload = typeof WorkspaceModelAccountLapsedPayload.Type;

const LAPSED_AUTH_SELECT = {
  organizationId: true,
  provider: true,
  refreshFailedAt: true,
  shares: {
    select: {
      organizationId: true,
      sharedByMember: { select: { id: true, deactivated: true } },
      organization: { select: { name: true } },
    },
  },
} satisfies Prisma.ThirdPartyModelAuthSelect;

type LapsedAuth = Prisma.ThirdPartyModelAuthGetPayload<{ select: typeof LAPSED_AUTH_SELECT }>;

interface SharedLapseOptions {
  readonly auth: LapsedAuth;
  readonly organizationId: string;
}

const sharedLapse = ({ auth: { provider, shares }, organizationId }: SharedLapseOptions) =>
  pipe(
    Array.findFirst(shares, (share) => share.organizationId === organizationId),
    Option.filter(({ sharedByMember }) => !sharedByMember.deactivated),
    Option.map(
      ({ sharedByMember, organization }): PoolAccountLapse => ({
        kind: "shared",
        provider,
        sharerId: sharedByMember.id,
        workspaceName: organization.name,
      }),
    ),
  );

const loadLapse = Effect.fn("WorkspaceModelAccountLapsedNotification.load")(function* ({
  organizationId,
  authId,
  lapsedOn,
}: WorkspaceModelAccountLapsedPayload) {
  const db = yield* PrismaService;

  const auth = yield* db.thirdPartyModelAuth.findUnique({
    where: { id: authId },
    select: LAPSED_AUTH_SELECT,
  });

  return pipe(
    Option.fromNullable(auth),
    Option.filter(({ refreshFailedAt }) =>
      Option.exists(
        Option.fromNullable(refreshFailedAt),
        (failedAt) => poolLapseDay(failedAt) === lapsedOn,
      ),
    ),
    Option.flatMap((lapsed) =>
      lapsed.organizationId === organizationId
        ? Option.some<PoolAccountLapse>({ kind: "workspace", provider: lapsed.provider })
        : sharedLapse({ auth: lapsed, organizationId }),
    ),
  );
});

export const WorkspaceModelAccountLapsedNotification = createNotification({
  id: WORKFLOW,
  activity: modelAccountLapsedSignals,
  payload: WorkspaceModelAccountLapsedPayload,
  membersToNotify: Effect.fn("WorkspaceModelAccountLapsedNotification.membersToNotify")(function* (
    payload: WorkspaceModelAccountLapsedPayload,
  ) {
    const db = yield* PrismaService;

    const lapse = yield* loadLapse(payload);

    if (Option.isNone(lapse)) return [];
    if (lapse.value.kind === "shared") return [lapse.value.sharerId];

    const admins = yield* db.member.findMany({
      where: {
        organizationId: payload.organizationId,
        role: { in: WORKSPACE_ADMIN_ROLES },
        deactivated: false,
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });

    return Array.map(admins, ({ id }) => id);
  }),
  create: Effect.fn("WorkspaceModelAccountLapsedNotification.create")(function* (
    payload: WorkspaceModelAccountLapsedPayload,
  ) {
    const lapse = yield* loadLapse(payload);

    if (Option.isNone(lapse)) return;

    const { kind, provider } = lapse.value;
    const content = Match.value(lapse.value).pipe(
      Match.when({ kind: "workspace" }, () => ({
        subject: m.notifications_model_pool_lapsed_workspace_subject({ provider }),
        body: m.notifications_model_pool_lapsed_workspace_body({ provider }),
        redirectUrl: `${appUrl}/settings/workspace/agents`,
      })),
      Match.when({ kind: "shared" }, ({ workspaceName }) => ({
        subject: m.notifications_model_pool_lapsed_shared_subject({ provider }),
        body: m.notifications_model_pool_lapsed_shared_body({
          provider,
          workspace: workspaceName,
        }),
        redirectUrl: `${appUrl}/settings/agents`,
      })),
      Match.exhaustive,
    );

    return {
      ...content,
      deduplicationKey: poolLapseKey(payload),
      tags: TAGS,
      deleteKeys: [],
      readKeys: [],
      data: {
        authId: payload.authId,
        provider,
        ownerKind: kind,
        workflow: WORKFLOW,
        tags: TAGS,
      },
    };
  }),
  afterCreate: Effect.fn("WorkspaceModelAccountLapsedNotification.afterCreate")(function* (
    rows: ReadonlyArray<CreatedNotificationRow>,
    payload: WorkspaceModelAccountLapsedPayload,
  ) {
    const analytics = yield* AnalyticsService;

    if (rows.length === 0) return;

    const lapse = yield* loadLapse(payload);

    if (Option.isNone(lapse)) return;

    yield* analytics
      .forAgent({ orgId: payload.organizationId })
      .capture("workspace_model_account_lapsed", {
        model_provider: lapse.value.provider,
        owner_kind: lapse.value.kind,
        $insert_id: poolLapseKey(payload),
      });
  }),
});
