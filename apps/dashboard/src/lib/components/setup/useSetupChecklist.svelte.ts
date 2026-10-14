import type { ConnectedProviderRecord } from "$lib/components/ui/settings/parts/agents/providerRow";
import type { SetupItem, SetupItemId, SetupSignals } from "./items";
import { m } from "@reintersect/copy/messages";
import { integrationToolkitSlug } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import { GENERAL_CIRCLE_SLUG } from "@reintersect/zero/helpers";
import { createQuery } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { watch } from "runed";
import { createContext } from "svelte";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";
import { isPlainClick } from "$lib/components/circleAbout/circleCard";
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
  #completionAttemptedFor = $state<string>();
  readonly #completion = useZeroMutation(() => ({
    mutator: mutators.member.completeSetupChecklist,
    settlement: "authoritative",
    key: () => this.#auth.memberId,
  }));
  readonly #member = $derived(
    this.#permissions.member?.id === this.#auth.memberId &&
      this.#permissions.member.organizationId === this.#auth.orgId
      ? this.#permissions.member
      : undefined,
  );
  readonly #memberReady = $derived(
    this.#permissions.query.complete &&
      !this.#permissions.query.stale &&
      this.#member !== undefined,
  );
  readonly #flow = $derived(this.#member?.role === "owner" ? "owner" : "joiner");
  readonly #dismissed = $derived(
    this.#memberReady && this.#member?.setupChecklistDismissedAt != null,
  );
  readonly #completed = $derived(
    this.#memberReady &&
      this.#member?.setupChecklistCompletedAt != null &&
      !this.#completion.isPendingFor(this.#auth.memberId),
  );
  readonly #active = $derived(this.#memberReady && !this.#dismissed && !this.#completed);
  readonly #skipped = $derived(
    (this.#member?.setupSkippedItems ?? []).filter((slug): slug is SetupItemId =>
      SETUP_ITEM_IDS.includes(slug as SetupItemId),
    ),
  );
  readonly #needsInvites = $derived(this.#flow === "owner" && this.#needsItem("invite"));
  readonly #needsIntegrations = $derived(this.#flow === "owner" && this.#needsItem("integrations"));

  readonly #orgQuery = useZeroQuery(() => (this.#active ? queries.orgs.current() : undefined));
  readonly #membersQuery = useZeroQuery(() =>
    this.#needsInvites ? queries.people.myPeople() : undefined,
  );
  readonly #invitationsQuery = useZeroQuery(() =>
    this.#needsInvites ? queries.orgs.pendingInvitations({ search: undefined }) : undefined,
  );
  readonly #providersQuery = useZeroQuery(() =>
    this.#needsItem("plan") ? queries.ai.modelProviders({}) : undefined,
  );
  readonly #generalPostQuery = useZeroQuery(() =>
    this.#needsItem("first-post") ? queries.posts.authoredInGeneralByMe({}) : undefined,
  );
  readonly #generalMessageQuery = useZeroQuery(() =>
    this.#needsItem("first-post") ? queries.replies.authoredInGeneralByMe({}) : undefined,
  );
  readonly #decisionsQuery = useZeroQuery(() =>
    this.#needsItem("decision") ? queries.decisions.resolvedByMe({ limit: 1 }) : undefined,
  );
  readonly #integrationsQuery = useZeroQuery(() =>
    this.#needsIntegrations ? queries.integrations.workspaceIntegrations({}) : undefined,
  );
  readonly #connectionsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: connectionsQueryKey(this.#auth.memberId),
      enabled: this.#needsItem("connectors"),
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
    this.#active &&
      this.#orgQuery.complete &&
      (!this.#needsInvites || (this.#membersQuery.complete && this.#invitationsQuery.complete)) &&
      (!this.#needsItem("plan") || this.#providersQuery.complete) &&
      (!this.#needsItem("first-post") ||
        (this.#generalPostQuery.complete && this.#generalMessageQuery.complete)) &&
      (!this.#needsItem("decision") || this.#decisionsQuery.complete) &&
      (!this.#needsIntegrations || this.#integrationsQuery.complete) &&
      (!(this.#needsItem("first-post") || this.#needsItem("decision")) || this.#landing.complete) &&
      (!this.#needsItem("connectors") || this.#connectionsQuery.isPending === false),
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
  readonly #signals: SetupSignals = $derived({
    flow: this.#flow,
    hasProvider: ((this.#providersQuery.current ?? []) as readonly ConnectedProviderRecord[]).some(
      (row) => !needsReconnect(row),
    ),
    memberCount: (this.#membersQuery.current?.length ?? 0) + Number(this.#member !== undefined),
    pendingInvites: this.#invitationsQuery.current?.length ?? 0,
    githubActive: this.#isIntegrationActive("Github"),
    linearActive: this.#isIntegrationActive("Linear"),
    connectionCount: this.#connectorCount,
    saidHiInGeneral:
      this.#generalPostQuery.current !== undefined ||
      this.#generalMessageQuery.current !== undefined,
    ownDecisions: this.#decisionsQuery.current?.length ?? 0,
    domainClaimed: (this.#orgQuery.current?.emailDomain ?? "").length > 0,
    usesPublicEmailDomain: this.#auth.usesPublicEmailDomain,
    generalCircle:
      this.#landing.circle?.slug === GENERAL_CIRCLE_SLUG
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

  constructor() {
    watch(
      [
        () => this.#auth.memberId,
        () => this.#ready && this.#openItems.length === 0,
        () => this.#completion.isPendingFor(this.#auth.memberId),
      ],
      ([memberId, complete, pending]) => {
        if (!complete || this.#completionAttemptedFor !== memberId)
          this.#completionAttemptedFor = undefined;
        if (!complete || pending || this.#completionAttemptedFor === memberId) return;

        this.#completionAttemptedFor = memberId;
        void this.#completion.mutate({ completedAt: Date.now(), skippedItems: this.#skipped });
      },
    );
  }

  #needsItem(id: SetupItemId) {
    return this.#active && !this.#skipped.includes(id);
  }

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
    return this.#ready || this.#dismissed || this.#completed;
  }

  dismiss() {
    analytics.capture("setup_checklist_dismissed", { open_items: this.#openItems.length });
    void this.#dismissal.mutate({ dismissedAt: Date.now() });
  }

  select(item: SetupItem, event: MouseEvent) {
    analytics.capture("setup_checklist_item_clicked", { item: item.id });

    if (item.focusesComposer && isPlainClick(event)) {
      event.preventDefault();
      void goto(item.href, { state: { focusComposer: true } });

      return;
    }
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

const [useSetupChecklist, setSetupChecklist] = createContext<SetupChecklistState>();

export { useSetupChecklist };

export const provideSetupChecklist = () => setSetupChecklist(new SetupChecklistState());
