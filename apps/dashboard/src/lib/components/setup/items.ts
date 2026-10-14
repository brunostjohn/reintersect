import type { SetupItemSlug } from "@reintersect/zero";
import type { AgentNounForms } from "$lib/preferences/types";
import { m } from "@reintersect/copy/messages";
import { SETUP_ITEM_SLUGS } from "@reintersect/zero";
import { GENERAL_CIRCLE_SLUG } from "@reintersect/zero/helpers";

export type SetupItemId = SetupItemSlug;

export type SetupPart = "talk" | "decide" | "act";

export interface SetupItem {
  readonly id: SetupItemId;
  readonly label: string;
  readonly circle?: { readonly emoji: string; readonly name: string };
  readonly hint: string;
  readonly note?: string;
  readonly href: string;
  readonly focusesComposer?: boolean;
  readonly done: boolean;
  readonly part: SetupPart;
}

export interface SetupSignals {
  readonly flow: "owner" | "joiner";
  readonly hasProvider: boolean;
  readonly memberCount: number;
  readonly pendingInvites: number;
  readonly githubActive: boolean;
  readonly linearActive: boolean;
  readonly connectionCount: number;
  readonly saidHiInGeneral: boolean;
  readonly ownDecisions: number;
  readonly domainClaimed: boolean;
  readonly usesPublicEmailDomain: boolean;
  readonly generalCircle: { readonly emoji: string; readonly name: string } | null;
  readonly landingPath: string;
  readonly skipped: readonly SetupItemId[];
  readonly agentNoun: AgentNounForms;
}

export const SETUP_ITEM_IDS: readonly SetupItemId[] = SETUP_ITEM_SLUGS;

export const SETUP_PARTS: readonly SetupPart[] = ["talk", "decide", "act"];

export const INVITES_PENDING_NOTE = m.sidebar_setup_invites_pending_note();

const planItem = (signals: SetupSignals): SetupItem => ({
  id: "plan",
  label: m.sidebar_setup_plan_label(),
  hint: m.sidebar_setup_plan_hint({ nounPlural: signals.agentNoun.lowerPlural }),
  href: "/onboarding/plan",
  done: signals.hasProvider,
  part: "act",
});

const connectorsItem = (signals: SetupSignals): SetupItem => ({
  id: "connectors",
  label: m.sidebar_setup_connectors_label(),
  hint: m.sidebar_setup_connectors_hint({ nounPlural: signals.agentNoun.lowerPlural }),
  href: "/onboarding/tools#connectors",
  done: signals.connectionCount > 0,
  part: "act",
});

const firstPostItem = (signals: SetupSignals): SetupItem => ({
  id: "first-post",
  label: m.sidebar_setup_first_post_label({
    circleName: signals.generalCircle?.name ?? m.sidebar_setup_default_circle_name(),
  }),
  ...(signals.generalCircle ? { circle: signals.generalCircle } : {}),
  hint: m.sidebar_setup_first_post_hint(),
  href: `/circles/${GENERAL_CIRCLE_SLUG}`,
  focusesComposer: true,
  done: signals.saidHiInGeneral,
  part: "decide",
});

const decisionItem = (signals: SetupSignals): SetupItem => ({
  id: "decision",
  label: m.sidebar_setup_decision_label(),
  hint: m.sidebar_setup_decision_hint(),
  href: signals.landingPath,
  done: signals.ownDecisions >= 1,
  part: "decide",
});

const domainItem = (signals: SetupSignals): SetupItem => ({
  id: "domain",
  label: m.onboarding_domain_title(),
  hint: m.sidebar_setup_domain_hint(),
  href: "/onboarding/domain",
  done: signals.domainClaimed,
  part: "talk",
});

const ownerItems = (signals: SetupSignals): readonly SetupItem[] => [
  planItem(signals),
  {
    id: "invite",
    label: m.common_labels_invite_people(),
    hint: m.sidebar_setup_invite_hint(),
    ...(signals.pendingInvites > 0 && signals.memberCount <= 1
      ? { note: INVITES_PENDING_NOTE }
      : {}),
    href: "/onboarding/team",
    done: signals.pendingInvites > 0 || signals.memberCount > 1,
    part: "talk",
  },
  {
    id: "integrations",
    label: m.sidebar_setup_integrations_label(),
    hint: m.sidebar_setup_integrations_hint(),
    href: "/onboarding/tools",
    done: signals.githubActive || signals.linearActive,
    part: "act",
  },
  connectorsItem(signals),
  firstPostItem(signals),
  decisionItem(signals),
  ...(signals.usesPublicEmailDomain ? [] : [domainItem(signals)]),
];

const joinerItems = (signals: SetupSignals): readonly SetupItem[] => [
  planItem(signals),
  connectorsItem(signals),
  firstPostItem(signals),
  decisionItem(signals),
];

export const deriveSetupItems = (signals: SetupSignals): readonly SetupItem[] =>
  (signals.flow === "owner" ? ownerItems(signals) : joinerItems(signals)).filter(
    (item) => !signals.skipped.includes(item.id),
  );

export const itemsForPart = (items: readonly SetupItem[], part: SetupPart) =>
  items.filter((item) => item.part === part);

export interface SetupLabelSegments {
  readonly before: string;
  readonly emoji?: string;
  readonly name?: string;
}

export const labelSegments = (item: SetupItem): SetupLabelSegments =>
  item.circle
    ? {
        before: item.label.slice(0, item.label.length - item.circle.name.length),
        emoji: item.circle.emoji,
        name: item.circle.name,
      }
    : { before: item.label };
