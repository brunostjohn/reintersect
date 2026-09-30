// i18n-ignore-file: storybook playground

import type { FlowWorld } from "./world.svelte";
import {
  ConnectionsRPC,
  DomainJoinRPC,
  IntegrationsRPC,
  MemberRPC,
  ModelRPC,
  WorkspaceDomainRPC,
} from "@reintersect/backend/client";
import { Array, Effect, Option } from "effect";
import { ACME_ORG } from "./onboardingWorld.svelte";
import { rpcRoute } from "./rpcFraming";
import { STORY_MEMBER_ID } from "./slackRows";

export const FAKE_OAUTH_ORIGIN = "https://storybook.invalid/oauth";

const DEVICE_CODE_TTL_MS = 10 * 60_000;

const GITHUB_REPOSITORIES = [
  { id: 101, fullName: "acme/web", defaultBranch: "main", private: false },
  { id: 102, fullName: "acme/api", defaultBranch: "main", private: true },
  { id: 103, fullName: "acme/infra", defaultBranch: "main", private: true },
  { id: 104, fullName: "acme/design-system", defaultBranch: "main", private: false },
];

const GRANOLA_FOLDERS = [
  { id: "fol_customer_calls", name: "Customer calls", parentFolderId: null },
  { id: "fol_design_reviews", name: "Design reviews", parentFolderId: null },
  { id: "fol_hiring", name: "Hiring", parentFolderId: null },
  { id: "fol_standups", name: "Standups", parentFolderId: null },
];

const addProvider = (world: FlowWorld, provider: "AnthropicClaudeCode" | "OpenAICodex") => {
  const { onboarding } = world;

  onboarding.modelProviders.push({
    id: world.slack.ids.make("modelauth"),
    provider,
    providerAccountId: world.slack.ids.make("provideraccount"),
    accountEmail: onboarding.user.email,
    refreshFailedAt: null,
    planType: null,
    sessionUsedPercent: null,
    sessionResetsAt: null,
    weeklyUsedPercent: null,
    weeklyResetsAt: null,
    usingExtraUsage: false,
    usageObservedAt: null,
    limitedUntil: null,
    createdAt: Date.now(),
  });
};

export const modelRoute = (world: FlowWorld) =>
  rpcRoute(ModelRPC)({
    BeginOauth: ({ provider }) =>
      Effect.sync(() => ({
        flow:
          provider === "OpenAICodex"
            ? {
                _tag: "Device" as const,
                userCode: "ACME-4821",
                verificationUrl: `${FAKE_OAUTH_ORIGIN}/codex/device`,
                intervalSeconds: 2,
                expiresAt: Date.now() + DEVICE_CODE_TTL_MS,
              }
            : {
                _tag: "Paste" as const,
                authoriseUrl: `${FAKE_OAUTH_ORIGIN}/claude/authorize`,
                callback: "ProviderPage" as const,
              },
      })),
    PollDeviceAuth: ({ provider }) =>
      Effect.sync(() => {
        if (!world.onboarding.deviceAuthorized) return { _tag: "Pending" as const };

        world.onboarding.deviceAuthorized = false;
        addProvider(world, provider);

        return {
          _tag: "Authorized" as const,
          email: Option.some(world.onboarding.user.email),
          outcome: "Added" as const,
        };
      }),
    CompleteOauth: ({ provider }) =>
      Effect.sync(() => {
        addProvider(world, provider);

        return { email: Option.some(world.onboarding.user.email), outcome: "Added" as const };
      }),
  });

export const connectionsRoute = (world: FlowWorld) =>
  rpcRoute(ConnectionsRPC)({
    ListConnections: () => Effect.sync(() => world.onboarding.connections),
    BeginConnection: ({ toolkitSlug, scope }) =>
      Effect.sync(() => {
        const id = world.slack.ids.make("connection");

        world.onboarding.connections.push({
          id,
          toolkitSlug,
          toolkitName: toolkitSlug,
          status: "INITIATED",
          statusReason: null,
          isDisabled: false,
          createdAt: new Date().toISOString(),
          scope,
        });
        world.pace.after(3000, () => {
          const connection = Array.findFirst(
            world.onboarding.connections,
            (candidate) => candidate.id === id,
          );

          Option.map(connection, (row) => Object.assign(row, { status: "ACTIVE" }));
        });

        return {
          connectedAccountId: id,
          redirectUrl: null,
          status: "INITIATED" as const,
          ownedProvider: null,
        };
      }),
    PollConnection: ({ connectedAccountId }) =>
      Effect.sync(() => ({
        status: Array.findFirst(
          world.onboarding.connections,
          (connection) => connection.id === connectedAccountId,
        ).pipe(
          Option.map((connection) => connection.status),
          Option.getOrElse(() => "FAILED" as const),
        ),
      })),
  });

export const integrationsRoute = (world: FlowWorld) =>
  rpcRoute(IntegrationsRPC)({
    BeginWorkspaceIntegration: ({ provider }) =>
      Effect.succeed({ authorizeUrl: `${FAKE_OAUTH_ORIGIN}/integrations/${provider}` }),
    ListWorkspaceGithubRepositories: () => Effect.succeed({ repositories: GITHUB_REPOSITORIES }),
    ConnectGranolaWorkspace: () =>
      Effect.sync(() => {
        const { integrations } = world.onboarding;
        const existing = Array.findFirst(integrations, (row) => row.provider === "Granola");

        if (Option.isSome(existing)) return { integrationId: existing.value.id };

        const id = world.slack.ids.make("integration");

        integrations.push({ id, provider: "Granola", accountLabel: "Granola" });

        return { integrationId: id };
      }),
    ListGranolaFolders: () => Effect.succeed({ folders: GRANOLA_FOLDERS, cached: false }),
    RegisterGranolaWebhook: () => Effect.succeed({ registered: true }),
  });

export const memberRoute = (world: FlowWorld) =>
  rpcRoute(MemberRPC)({
    BulkInviteMembers: ({ emails }) =>
      Effect.sync(() => {
        world.onboarding.invitedEmails.push(...emails);

        return {
          failures: [],
          invitations: Array.map(emails, (email) => ({
            id: world.slack.ids.make("invitation"),
            email,
          })),
        };
      }),
  });

export const workspaceDomainRoute = (world: FlowWorld) =>
  rpcRoute(WorkspaceDomainRPC)({
    PreviewWorkspaceDomain: ({ domain }) =>
      Effect.succeed({ domain, claimable: domain.length > 0, reason: null }),
    ClaimWorkspaceDomain: ({ domain, autoJoin }) =>
      Effect.sync(() => {
        const { org } = world.onboarding;

        if (org !== null) {
          world.onboarding.org = { ...org, emailDomain: domain, letUsersJoinByDomain: autoJoin };
        }

        return { domain };
      }),
  });

export const domainJoinRoute = (world: FlowWorld) =>
  rpcRoute(DomainJoinRPC)({
    AcceptDomainJoinOffer: ({ organizationId }) =>
      Effect.sync(() => {
        const name = world.onboarding.offer?.name ?? ACME_ORG.name;

        world.onboarding.org = { ...ACME_ORG, id: organizationId, name };
        world.onboarding.offer = null;
        world.onboarding.emit("joinedByDomain");

        return { organizationId, memberId: STORY_MEMBER_ID };
      }),
    DismissDomainJoinOffer: () =>
      Effect.sync(() => {
        world.onboarding.offer = null;
        world.onboarding.emit("offerDismissed");

        return { dismissed: true as const };
      }),
  });
