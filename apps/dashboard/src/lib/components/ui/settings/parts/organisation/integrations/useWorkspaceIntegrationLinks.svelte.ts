import type { IntegrationProviderValue } from "@reintersect/backend/schema";
import type { ConnectorHistoryDays, WorkspaceGranolaFolder } from "@reintersect/effect/schema";
import type { GranolaFolderTarget } from "./useGranolaConnect.svelte";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { clampImportWindow, GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
import { mutators, queries } from "@reintersect/zero";
import {
  agreedHistoryDays,
  connectorImportKey,
  connectorLinkState,
  latestConnectorImports,
} from "$lib/components/ui/settings/parts/circle/connectorRows";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useWorkspacePlan } from "$lib/hooks";

const DEFAULT_HISTORY_DAYS: ConnectorHistoryDays = 90;

interface WorkspaceLinkToggle {
  readonly provider: IntegrationProviderValue;
  readonly externalId: string;
  readonly externalName: string | null;
  readonly linked: boolean;
}

interface WorkspaceCommentBack {
  readonly provider: IntegrationProviderValue;
  readonly externalId: string;
  readonly commentBack: boolean;
}

class WorkspaceIntegrationLinksStore {
  readonly #granolaFolders: () => readonly WorkspaceGranolaFolder[];
  readonly #provider: () => IntegrationProviderValue;

  readonly #plan = useWorkspacePlan();
  readonly #workspaceLinksQuery = useZeroQuery(() => queries.integrations.workspaceLinks({}));
  readonly #importsQuery = useZeroQuery(() => queries.integrations.workspaceConnectorImports({}));
  readonly #circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  readonly #githubCircleLinksQuery = useZeroQuery(() =>
    queries.integrations.providerCircleLinks({ provider: "Github" }),
  );
  readonly #linearCircleLinksQuery = useZeroQuery(() =>
    queries.integrations.providerCircleLinks({ provider: "Linear" }),
  );
  readonly #granolaCircleLinksQuery = useZeroQuery(() =>
    queries.integrations.providerCircleLinks({ provider: "Granola" }),
  );

  readonly #linkWorkspace = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.linkWorkspace,
    errorMessage: m.settings_workspace_integrations_link_workspace_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  readonly #unlinkWorkspace = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.unlinkWorkspace,
    errorMessage: m.settings_workspace_integrations_unlink_workspace_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  readonly #setCommentBack = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.setCommentBack,
    errorMessage: m.settings_workspace_integrations_comment_back_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  readonly #linkCircle = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.linkCircle,
    errorMessage: m.settings_workspace_integrations_link_circle_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  readonly #unlinkCircle = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.unlinkCircle,
    errorMessage: m.settings_workspace_integrations_unlink_circle_failed(),
    key: (args: { externalId: string }) => args.externalId,
  }));
  readonly #setHistoryDays = useZeroMutation(() => ({
    mutator: mutators.workspaceIntegrations.setHistoryDays,
    errorMessage: m.settings_workspace_integrations_history_days_failed(),
  }));

  #chosenHistoryDays = $state<ConnectorHistoryDays | null>(null);

  readonly #workspaceLinks = $derived(this.#workspaceLinksQuery.current ?? []);
  readonly #imports = $derived(latestConnectorImports(this.#importsQuery.current ?? []));
  readonly #circleOptions = $derived(
    (this.#circlesQuery.current ?? [])
      .map(({ team }) => team)
      .filter((team) => team !== undefined)
      .map(({ id, name, emoji }) => ({ id, name, emoji: emoji ?? null })),
  );
  readonly #granolaWorkspaceLinks = $derived(
    this.#workspaceLinks.filter((link) => link.provider === "Granola"),
  );
  readonly #granolaCircleLinks = $derived(this.#granolaCircleLinksQuery.current ?? []);
  readonly #granolaEverything = $derived(
    this.#granolaWorkspaceLinks.some((link) => link.externalId === GRANOLA_WORKSPACE_FOLDER_ID),
  );
  readonly #granolaLinked = $derived(
    this.#granolaWorkspaceLinks.length > 0 || this.#granolaCircleLinks.length > 0,
  );
  readonly #linkedHistoryDays = $derived(
    agreedHistoryDays(this.#workspaceLinks.filter((link) => link.provider === this.#provider())),
  );
  readonly #historyDays = $derived(
    clampImportWindow({
      days: this.#linkedHistoryDays ?? this.#chosenHistoryDays ?? DEFAULT_HISTORY_DAYS,
      paid: this.#plan.paid,
    }),
  );

  constructor(
    granolaFolders: () => readonly WorkspaceGranolaFolder[],
    provider: () => IntegrationProviderValue,
  ) {
    this.#granolaFolders = granolaFolders;
    this.#provider = provider;
  }

  get historyDays() {
    return this.#historyDays;
  }

  get paid() {
    return this.#plan.paid;
  }

  get circleOptions() {
    return this.#circleOptions;
  }

  get granolaEverything() {
    return this.#granolaEverything;
  }

  get granolaLinked() {
    return this.#granolaLinked;
  }

  get linksComplete() {
    return this.#workspaceLinksQuery.complete;
  }

  get linksFailed() {
    return this.#workspaceLinksQuery.error !== undefined;
  }

  setHistoryDays = (days: ConnectorHistoryDays) => {
    this.#chosenHistoryDays = days;

    void this.#setHistoryDays.mutate({
      provider: this.#provider(),
      externalId: null,
      teamId: null,
      historyDays: days,
    });
  };

  circleLinksFor = (provider: IntegrationProviderValue) =>
    this.#circleLinksQueryFor(provider).current ?? [];

  circleLinksComplete = (provider: IntegrationProviderValue) =>
    this.#circleLinksQueryFor(provider).complete;

  workspaceLinksFor = (provider: IntegrationProviderValue) =>
    this.#workspaceLinks.filter((link) => link.provider === provider);

  linkedIdsFor = (provider: IntegrationProviderValue) =>
    new Set(this.workspaceLinksFor(provider).map((link) => link.externalId));

  linkStateFor = (provider: IntegrationProviderValue) => (externalId: string) =>
    connectorLinkState({
      externalId,
      circleLinks: [],
      workspaceLinks: this.workspaceLinksFor(provider),
    });

  importFor = (provider: IntegrationProviderValue) => (externalId: string) =>
    this.#imports.get(connectorImportKey(provider, externalId));

  isPending = (externalId: string) =>
    this.#linkWorkspace.isPendingFor(externalId) ||
    this.#unlinkWorkspace.isPendingFor(externalId) ||
    this.#setCommentBack.isPendingFor(externalId);

  toggle = ({ provider, externalId, externalName, linked }: WorkspaceLinkToggle) => {
    if (!linked) {
      void this.#unlinkWorkspace.mutate({ provider, externalId });
      return;
    }

    void this.#linkWorkspace.mutate({
      id: createId(),
      provider,
      externalId,
      externalName,
      historyDays: this.#historyDays,
    });
  };

  setCommentBack = ({ provider, externalId, commentBack }: WorkspaceCommentBack) => {
    void this.#setCommentBack.mutate({ provider, externalId, teamId: null, commentBack });
  };

  granolaChoice = (folderId: string) => ({
    everyone: this.#granolaWorkspaceLinks.some((link) => link.externalId === folderId),
    circleIds: new Set(
      this.#granolaCircleLinks
        .filter((link) => link.externalId === folderId)
        .map((link) => link.teamId),
    ),
  });

  isGranolaSaving = (folderId: string) =>
    this.#linkWorkspace.isPendingFor(folderId) ||
    this.#unlinkWorkspace.isPendingFor(folderId) ||
    this.#linkCircle.isPendingFor(folderId) ||
    this.#unlinkCircle.isPendingFor(folderId);

  chooseGranola = ({ folderId, circleId, chosen }: GranolaFolderTarget) => {
    const current = this.granolaChoice(folderId);
    const link = {
      id: createId(),
      provider: "Granola" as const,
      externalId: folderId,
      externalName: this.#granolaFolderName(folderId),
      historyDays: this.#historyDays,
    };

    if (circleId !== null && !chosen) {
      void this.#unlinkCircle.mutate({
        provider: "Granola",
        teamId: circleId,
        externalId: folderId,
      });
      return;
    }

    if (circleId !== null) {
      void this.#linkCircle.mutate({ ...link, teamId: circleId });

      if (current.everyone) {
        void this.#unlinkWorkspace.mutate({ provider: "Granola", externalId: folderId });
      }

      return;
    }

    if (!chosen) {
      void this.#unlinkWorkspace.mutate({ provider: "Granola", externalId: folderId });
      return;
    }

    void this.#linkWorkspace.mutate(link);

    for (const teamId of current.circleIds) {
      void this.#unlinkCircle.mutate({ provider: "Granola", teamId, externalId: folderId });
    }
  };

  #circleLinksQueryFor = (provider: IntegrationProviderValue) => {
    if (provider === "Github") return this.#githubCircleLinksQuery;
    if (provider === "Linear") return this.#linearCircleLinksQuery;

    return this.#granolaCircleLinksQuery;
  };

  #granolaFolderName = (folderId: string) => {
    if (folderId === GRANOLA_WORKSPACE_FOLDER_ID) return "Everything";

    return this.#granolaFolders().find((folder) => folder.id === folderId)?.name ?? null;
  };
}

export const useWorkspaceIntegrationLinks = (
  granolaFolders: () => readonly WorkspaceGranolaFolder[],
  provider: () => IntegrationProviderValue,
) => new WorkspaceIntegrationLinksStore(granolaFolders, provider);
