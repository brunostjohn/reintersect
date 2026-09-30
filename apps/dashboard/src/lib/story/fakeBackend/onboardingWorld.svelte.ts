// i18n-ignore-file: storybook playground

import type { Connection } from "@reintersect/backend/schema";
import type { ModelProvider } from "@reintersect/database";
import type { DomainJoinOffer } from "$lib/components/authGuard/types";
import { Array } from "effect";
import { STORY_MEMBER_ID, STORY_NOW, STORY_ORG_ID, STORY_USER_ID } from "./slackRows";

export type OnboardingSignal = "profileSaved" | "joinedByDomain" | "offerDismissed";

export interface StoryUser {
  readonly id: string;
  readonly email: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
}

export interface StoryOrg {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly emailDomain: string | null;
  readonly letUsersJoinByDomain: boolean;
}

export interface StoryIntegration {
  readonly id: string;
  readonly provider: "Github" | "Linear" | "Granola";
  readonly accountLabel: string;
}

export interface StoryModelProviderRow {
  readonly id: string;
  readonly provider: ModelProvider;
  readonly providerAccountId: string;
  readonly accountEmail: string;
  readonly refreshFailedAt: number | null;
  readonly planType: string | null;
  readonly sessionUsedPercent: number | null;
  readonly sessionResetsAt: number | null;
  readonly weeklyUsedPercent: number | null;
  readonly weeklyResetsAt: number | null;
  readonly usingExtraUsage: boolean;
  readonly usageObservedAt: number | null;
  readonly limitedUntil: number | null;
  readonly createdAt: number;
}

export interface OnboardingSeed {
  readonly email: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly org: StoryOrg | null;
  readonly offer: DomainJoinOffer | null;
}

export const ACME_ORG: StoryOrg = {
  id: STORY_ORG_ID,
  name: "Acme",
  slug: "acme",
  emailDomain: null,
  letUsersJoinByDomain: false,
};

export class OnboardingWorld {
  readonly seed: OnboardingSeed;

  user = $state<StoryUser>({ id: STORY_USER_ID, email: "", firstName: null, lastName: null });
  org = $state<StoryOrg | null>(null);
  offer = $state<DomainJoinOffer | null>(null);
  invitedEmails = $state<string[]>([]);
  integrations = $state<StoryIntegration[]>([]);
  connections = $state<Connection[]>([]);
  modelProviders = $state<StoryModelProviderRow[]>([]);
  deviceAuthorized = $state(false);
  signal = $state<{ readonly kind: OnboardingSignal; readonly at: number } | null>(null);

  readonly memberId = $derived(this.org === null ? "" : STORY_MEMBER_ID);

  readonly orgRow = $derived(
    this.org === null
      ? undefined
      : {
          ...this.org,
          logo: null,
          imageTransformedAt: null,
          createdAt: STORY_NOW,
          metadata: null,
        },
  );

  readonly workspaceIntegrationRows = $derived(
    Array.map(this.integrations, (integration) => ({
      id: integration.id,
      organizationId: STORY_ORG_ID,
      provider: integration.provider,
      installedByMemberId: STORY_MEMBER_ID,
      status: "Active" as const,
      composioConnectedAccountId: null,
      accountLabel: integration.accountLabel,
      accountExternalId: null,
      tokenExpiresAt: null,
      refreshFailedAt: null,
      createdAt: STORY_NOW,
      updatedAt: STORY_NOW,
      metadata: null,
      installedByMember: undefined,
    })),
  );

  constructor(seed: OnboardingSeed) {
    this.seed = seed;
    this.reset();
  }

  emit = (kind: OnboardingSignal) => {
    this.signal = { kind, at: Date.now() };
  };

  reset = () => {
    this.user = {
      id: STORY_USER_ID,
      email: this.seed.email,
      firstName: this.seed.firstName,
      lastName: this.seed.lastName,
    };
    this.org = this.seed.org;
    this.offer = this.seed.offer;
    this.invitedEmails = [];
    this.integrations = [];
    this.connections = [];
    this.modelProviders = [];
    this.deviceAuthorized = false;
    this.signal = null;
  };
}
