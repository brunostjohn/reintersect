import type { SetupItemSlug } from "@reintersect/zero";
import type { Href } from "expo-router";
import { m } from "@reintersect/copy/messages";
import { SETUP_ITEM_SLUGS } from "@reintersect/zero";
import { GENERAL_CIRCLE_SLUG } from "@reintersect/zero/helpers";
import { Array } from "effect";

export interface SetupCircle {
  readonly emoji: string;
  readonly name: string;
}

export interface LandingCircle extends SetupCircle {
  readonly slug: string;
}

export interface SetupSignals {
  readonly flow: "owner" | "joiner";
  readonly hasProvider: boolean;
  readonly memberCount: number;
  readonly pendingInvites: number;
  readonly integrationActive: boolean;
  readonly connectionCount: number;
  readonly saidHiInGeneral: boolean;
  readonly ownDecisions: number;
  readonly domainClaimed: boolean;
  readonly usesPublicEmailDomain: boolean;
  readonly generalCircle: SetupCircle | null;
  readonly landingCircle: LandingCircle | null;
  readonly skipped: ReadonlyArray<SetupItemSlug>;
  readonly nounPlural: string;
}

export interface SetupItem {
  readonly id: SetupItemSlug;
  readonly label: string;
  readonly hint: string;
  readonly note?: string;
  readonly href: Href;
  readonly done: boolean;
}

export const isSetupItemSlug = (slug: string): slug is SetupItemSlug =>
  Array.some(SETUP_ITEM_SLUGS, (id) => id === slug);

const planItem = (signals: SetupSignals): SetupItem => ({
  id: "plan",
  label: m.sidebar_setup_plan_label(),
  hint: m.sidebar_setup_plan_hint({ nounPlural: signals.nounPlural }),
  href: "/settings/agents/providers",
  done: signals.hasProvider,
});

const connectorsItem = (signals: SetupSignals): SetupItem => ({
  id: "connectors",
  label: m.sidebar_setup_connectors_label(),
  hint: m.sidebar_setup_connectors_hint({ nounPlural: signals.nounPlural }),
  href:
    signals.flow === "owner"
      ? "/settings/agents/workspace/connectors"
      : "/settings/agents/connectors",
  done: signals.connectionCount > 0,
});

const firstPostItem = ({ generalCircle, saidHiInGeneral }: SetupSignals): SetupItem => ({
  id: "first-post",
  label: m.sidebar_setup_first_post_label({
    circleName: generalCircle
      ? `${generalCircle.emoji} ${generalCircle.name}`.trim()
      : m.sidebar_setup_default_circle_name(),
  }),
  hint: m.sidebar_setup_first_post_hint(),
  href: {
    pathname: "/circle/[slug]",
    params: { focusComposer: "1", slug: GENERAL_CIRCLE_SLUG },
  },
  done: saidHiInGeneral,
});

const decisionItem = ({ landingCircle, ownDecisions }: SetupSignals): SetupItem => ({
  id: "decision",
  label: m.sidebar_setup_decision_label(),
  hint: m.sidebar_setup_decision_hint(),
  href: landingCircle ? `/circle/${landingCircle.slug}` : "/composer",
  done: ownDecisions >= 1,
});

const domainItem = (signals: SetupSignals): SetupItem => ({
  id: "domain",
  label: m.onboarding_domain_title(),
  hint: m.sidebar_setup_domain_hint(),
  href: "/settings/workspace",
  done: signals.domainClaimed,
});

const inviteItem = ({ pendingInvites, memberCount }: SetupSignals): SetupItem => ({
  id: "invite",
  label: m.common_labels_invite_people(),
  hint: m.sidebar_setup_invite_hint(),
  ...(pendingInvites > 0 && memberCount <= 1
    ? { note: m.sidebar_setup_invites_pending_note() }
    : {}),
  href: { pathname: "/settings/members", params: { invite: "true" } },
  done: pendingInvites > 0 || memberCount > 1,
});

const integrationsItem = (signals: SetupSignals): SetupItem => ({
  id: "integrations",
  label: m.sidebar_setup_integrations_label(),
  hint: m.sidebar_setup_integrations_hint(),
  href: "/settings/integrations",
  done: signals.integrationActive,
});

const ownerItems = (signals: SetupSignals) => [
  planItem(signals),
  inviteItem(signals),
  integrationsItem(signals),
  connectorsItem(signals),
  firstPostItem(signals),
  decisionItem(signals),
  ...(signals.usesPublicEmailDomain ? [] : [domainItem(signals)]),
];

const joinerItems = (signals: SetupSignals) => [
  planItem(signals),
  connectorsItem(signals),
  firstPostItem(signals),
  decisionItem(signals),
];

export const deriveSetupItems = (signals: SetupSignals) =>
  Array.filter(
    signals.flow === "owner" ? ownerItems(signals) : joinerItems(signals),
    (item) => !Array.contains(signals.skipped, item.id),
  );
