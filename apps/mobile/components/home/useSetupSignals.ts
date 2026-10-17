import type { QueryResultType } from "@reintersect/database/zero";
import type { SetupItemSlug } from "@reintersect/zero";
import type { LandingCircle, SetupCircle } from "@/components/home/setupItems";
import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { integrationToolkitSlug } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { GENERAL_CIRCLE_SLUG } from "@reintersect/zero/helpers";
import { useQuery } from "@tanstack/react-query";
import { Array, Duration, Effect, Option } from "effect";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { ConnectionsRPCClient } from "@/lib/effect/rpc";

export interface SetupScope {
  readonly active: boolean;
  readonly owner: boolean;
  readonly memberId: string | undefined;
  readonly needs: (id: SetupItemSlug) => boolean;
}

type Circles = QueryResultType<typeof queries.circles.myCircles>;

const AUTH_DATA_STALE_MS = Duration.toMillis(Duration.minutes(5));
const INTEGRATION_TOOLKIT_SLUGS: ReadonlyArray<string> = [
  integrationToolkitSlug("Github"),
  integrationToolkitSlug("Linear"),
];

const readConnections = Effect.fnUntraced(function* () {
  const client = yield* ConnectionsRPCClient;
  return yield* client.ListConnections();
});

const readAuthData = Effect.fnUntraced(function* () {
  const client = yield* APIClient;
  return yield* client.User.getAuthData();
});

const isComplete = (details: { type: string } | undefined) => details?.type === "complete";

const landingCircleOf = (circles: Circles): LandingCircle | null => {
  const teams = Array.filterMap(circles, ({ team }) => Option.fromNullable(team));
  const landing =
    teams.find(({ slug }) => slug === GENERAL_CIRCLE_SLUG) ??
    teams.find(({ visibility }) => visibility === "public");

  return landing ? { emoji: landing.emoji, name: landing.name, slug: landing.slug } : null;
};

const generalCircleOf = (landing: LandingCircle | null): SetupCircle | null =>
  landing?.slug === GENERAL_CIRCLE_SLUG ? { emoji: landing.emoji, name: landing.name } : null;

const useWorkspaceSignals = ({ active, owner, memberId, needs }: SetupScope) => {
  const needsDomain = owner && needs("domain");
  const [org, orgDetails] = useZeroQuery(active && queries.orgs.current());
  const authData = useQuery(
    eq.queryOptions({
      queryKey: ["setupChecklist", "authData", memberId],
      enabled: needsDomain,
      queryFn: readAuthData,
      staleTime: AUTH_DATA_STALE_MS,
    }),
  );

  return {
    waiting: !isComplete(orgDetails) || (needsDomain && authData.isPending),
    workspaceName: org?.name ?? m.common_labels_your_workspace(),
    domainClaimed: Boolean(org?.emailDomain),
    usesPublicEmailDomain: authData.data?.usesPublicEmailDomain === true,
  };
};

const useTeamSignals = ({ owner, needs }: SetupScope) => {
  const needsInvites = owner && needs("invite");
  const needsIntegrations = owner && needs("integrations");
  const [people, peopleDetails] = useZeroQuery(needsInvites && queries.people.myPeople());
  const [invitations, invitationsDetails] = useZeroQuery(
    needsInvites && queries.orgs.pendingInvitations({ search: undefined }),
  );
  const [integrations, integrationsDetails] = useZeroQuery(
    needsIntegrations && queries.integrations.workspaceIntegrations({}),
  );
  const invitesWaiting = !(isComplete(peopleDetails) && isComplete(invitationsDetails));

  return {
    waiting:
      (needsInvites && invitesWaiting) || (needsIntegrations && !isComplete(integrationsDetails)),
    memberCount: Array.length(people ?? []) + 1,
    pendingInvites: Array.length(invitations ?? []),
    integrationActive: Array.some(
      integrations ?? [],
      (row) =>
        (row.provider === "Github" || row.provider === "Linear") &&
        row.status === "Active" &&
        row.refreshFailedAt === null,
    ),
  };
};

const useActivitySignals = ({ needs }: SetupScope) => {
  const needsPost = needs("first-post");
  const needsDecision = needs("decision");
  const [generalPost, postsDetails] = useZeroQuery(
    needsPost && queries.posts.authoredInGeneralByMe({}),
  );
  const [generalReply, repliesDetails] = useZeroQuery(
    needsPost && queries.replies.authoredInGeneralByMe({}),
  );
  const [decisions, decisionsDetails] = useZeroQuery(
    needsDecision && queries.decisions.resolvedByMe({ limit: 1 }),
  );
  const [circles, circlesDetails] = useZeroQuery(
    (needsPost || needsDecision) && queries.circles.myCircles(),
  );
  const pending = [
    needsPost && !(isComplete(postsDetails) && isComplete(repliesDetails)),
    needsDecision && !isComplete(decisionsDetails),
    (needsPost || needsDecision) && !isComplete(circlesDetails),
  ];
  const landingCircle = landingCircleOf(circles ?? []);

  return {
    waiting: pending.some(Boolean),
    saidHiInGeneral: generalPost !== undefined || generalReply !== undefined,
    ownDecisions: Array.length(decisions ?? []),
    generalCircle: generalCircleOf(landingCircle),
    landingCircle,
  };
};

const useAgentSignals = ({ owner, memberId, needs }: SetupScope) => {
  const needsPlan = needs("plan");
  const needsConnectors = needs("connectors");
  const [providers, providersDetails] = useZeroQuery(needsPlan && queries.ai.modelProviders({}));
  const connections = useQuery(
    eq.queryOptions({
      queryKey: ["setupChecklist", "connections", memberId],
      enabled: needsConnectors,
      queryFn: readConnections,
    }),
  );

  return {
    waiting:
      (needsPlan && !isComplete(providersDetails)) || (needsConnectors && connections.isPending),
    hasProvider: Array.some(providers ?? [], (row) => row.refreshFailedAt === null),
    connectionCount: Array.filter(
      connections.data ?? [],
      ({ scope, status, toolkitSlug }) =>
        (scope === "workspace") === owner &&
        status === "ACTIVE" &&
        !INTEGRATION_TOOLKIT_SLUGS.includes(toolkitSlug),
    ).length,
  };
};

export const useSetupSignals = (scope: SetupScope) => {
  const { workspaceName, waiting: workspaceWaiting, ...workspace } = useWorkspaceSignals(scope);
  const { waiting: teamWaiting, ...team } = useTeamSignals(scope);
  const { waiting: activityWaiting, ...activity } = useActivitySignals(scope);
  const { waiting: agentWaiting, ...agents } = useAgentSignals(scope);
  const waiting = [workspaceWaiting, teamWaiting, activityWaiting, agentWaiting];

  return {
    ready: scope.active && !waiting.some(Boolean),
    workspaceName,
    signals: { ...workspace, ...team, ...activity, ...agents },
  };
};
