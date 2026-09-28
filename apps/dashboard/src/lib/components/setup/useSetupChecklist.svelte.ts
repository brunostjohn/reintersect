import type { ConnectedProviderRecord } from "$lib/components/ui/settings/parts/agents/providerRow";
import type { SetupItem, SetupItemId, SetupSignals } from "./items";
import { m } from "@reintersect/copy/messages";
import { integrationToolkitSlug } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { createQuery } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";
import { connectionsInScope, connectionsQueryKey } from "$lib/components/connections";
import { ONBOARDING_FINISH_PATH_STORAGE_KEY } from "$lib/components/onboarding/useOnboardingFlow.svelte";
import { needsReconnect } from "$lib/components/ui/settings/parts/agents/providerRow";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { WORKSPACE_FALLBACK_NAME } from "$lib/constants";
import { ConnectionsRPCClient, eq } from "$lib/effect";
import { useCircleLanding, useOrgPermissions } from "$lib/hooks";
import { useAgentNoun } from "$lib/preferences";
import { deriveSetupItems, SETUP_ITEM_IDS } from "./items";

const INTEGRATION_TOOLKIT_SLUGS = new Set<string>([
  integrationToolkitSlug("Github"),
  integrationToolkitSlug("Linear"),
]);

export class SetupChecklistState {
  readonly #auth = useAuthContext();
  readonly #agentNoun = useAgentNoun();
  readonly #permissions = useOrgPermissions();
  readonly #landing = useCircleLanding();
  readonly #isAdminOrOwner = $derived(this.#permissions.hasRole(["admin", "owner"]));
  readonly #flow = $derived(this.#permissions.hasRole("owner") ? "owner" : "joiner");
  readonly #dismissed = $derived(this.#permissions.member?.setupChecklistDismissedAt != null);

  readonly #orgQuery = useZeroQuery(() => (this.#dismissed ? undefined : queries.orgs.current()));
  readonly #membersQuery = useZeroQuery(() =>
    this.#dismissed ? undefined : queries.people.myPeople(),
  );
  readonly #invitationsQuery = useZeroQuery(() =>
    !this.#dismissed && this.#isAdminOrOwner
      ? queries.orgs.pendingInvitations({ search: undefined })
      : undefined,
  );
  readonly #providersQuery = useZeroQuery(() =>
    this.#dismissed ? undefined : queries.ai.modelProviders({}),
  );
  readonly #postsQuery = useZeroQuery(() =>
    this.#dismissed ? undefined : queries.posts.authoredByMe({ limit: 2 }),
  );
  readonly #repliesQuery = useZeroQuery(() =>
    this.#dismissed ? undefined : queries.replies.authoredByMe({ limit: 1 }),
  );
  readonly #decisionsQuery = useZeroQuery(() =>
    this.#dismissed ? undefined : queries.decisions.resolvedByMe({ limit: 1 }),
  );
  readonly #integrationsQuery = useZeroQuery(() =>
    this.#dismissed ? undefined : queries.integrations.workspaceIntegrations({}),
  );
  readonly #connectionsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: connectionsQueryKey(this.#auth.memberId),
      enabled: this.#auth.memberId.length > 0 && !this.#dismissed,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client.ListConnections();
      }),
    }),
  );

  readonly #dismissal = useZeroMutation(() => ({
    mutator: mutators.member.dismissSetupChecklist,
    errorMessage: m.sidebar_setup_hide_failed(),
  }));
  readonly #skipMutation = useZeroMutation(() => ({
    mutator: mutators.member.skipSetupItem,
    errorMessage: m.sidebar_setup_skip_failed(),
  }));

  readonly #ready = $derived(
    !this.#dismissed &&
      this.#permissions.query.complete &&
      this.#orgQuery.complete &&
      this.#membersQuery.complete &&
      this.#providersQuery.complete &&
      this.#postsQuery.complete &&
      this.#repliesQuery.complete &&
      this.#decisionsQuery.complete &&
      this.#integrationsQuery.complete &&
      this.#landing.complete &&
      this.#connectionsQuery.isPending === false &&
      (!this.#isAdminOrOwner || this.#invitationsQuery.complete),
  );
  readonly #connectorCount = $derived(
    connectionsInScope(
      this.#connectionsQuery.data ?? [],
      this.#flow === "owner" ? "workspace" : "member",
    ).filter(
      ({ status, toolkitSlug }) =>
        status === "ACTIVE" && !INTEGRATION_TOOLKIT_SLUGS.has(toolkitSlug),
    ).length,
  );
  readonly #skipped = $derived(
    (this.#permissions.member?.setupSkippedItems ?? []).filter((slug): slug is SetupItemId =>
      SETUP_ITEM_IDS.includes(slug as SetupItemId),
    ),
  );
  readonly #signals: SetupSignals = $derived({
    flow: this.#flow,
    hasProvider: ((this.#providersQuery.current ?? []) as readonly ConnectedProviderRecord[]).some(
      (row) => !needsReconnect(row),
    ),
    memberCount:
      (this.#membersQuery.current?.length ?? 0) + Number(this.#permissions.member !== undefined),
    pendingInvites: this.#invitationsQuery.current?.length ?? 0,
    githubActive: this.#isIntegrationActive("Github"),
    linearActive: this.#isIntegrationActive("Linear"),
    connectionCount: this.#connectorCount,
    ownPosts: this.#postsQuery.current?.length ?? 0,
    ownReplies: this.#repliesQuery.current?.length ?? 0,
    ownDecisions: this.#decisionsQuery.current?.length ?? 0,
    domainClaimed: (this.#orgQuery.current?.emailDomain ?? "").length > 0,
    usesPublicEmailDomain: this.#auth.usesPublicEmailDomain,
    landingCircle: this.#landing.circle
      ? { emoji: this.#landing.circle.emoji, name: this.#landing.circle.name }
      : null,
    landingPath: this.#landing.path,
    skipped: this.#skipped,
    agentNoun: this.#agentNoun,
  });
  readonly #items = $derived(deriveSetupItems(this.#signals));
  readonly #openItems = $derived(this.#items.filter(({ done }) => !done));
  readonly #notes = $derived(
    this.#items.flatMap(({ id, note }) => (note === undefined ? [] : [{ id, note }])),
  );

  #isIntegrationActive(provider: "Github" | "Linear") {
    return (this.#integrationsQuery.current ?? []).some(
      (row) => row.provider === provider && row.status === "Active" && row.refreshFailedAt == null,
    );
  }

  get ready() {
    return this.#ready;
  }

  get workspaceName() {
    return this.#orgQuery.current?.name ?? WORKSPACE_FALLBACK_NAME;
  }

  get items() {
    return this.#items;
  }

  get openItems() {
    return this.#openItems;
  }

  get doneCount() {
    return this.#items.filter(({ done }) => done).length;
  }

  get notes() {
    return this.#notes;
  }

  get total() {
    return this.#items.length;
  }

  get dismissed() {
    return this.#dismissed;
  }

  get visible() {
    return this.#ready && !this.#dismissed && this.#openItems.length > 0;
  }

  get settled() {
    return this.#ready || this.#dismissed;
  }

  dismiss() {
    analytics.capture("setup_checklist_dismissed", { open_items: this.#openItems.length });
    void this.#dismissal.mutate({ dismissedAt: Date.now() });
  }

  select(item: SetupItem) {
    analytics.capture("setup_checklist_item_clicked", { item: item.id });

    if (!item.href.startsWith("/onboarding/")) return;

    sessionStorage.setItem(
      ONBOARDING_FINISH_PATH_STORAGE_KEY,
      `${page.url.pathname}${page.url.search}`,
    );
  }

  skip(id: SetupItemId) {
    analytics.capture("setup_checklist_item_skipped", { item: id });
    void this.#skipMutation.mutate({ slug: id });
  }
}

export const useSetupChecklist = () => new SetupChecklistState();
