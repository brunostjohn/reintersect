import type { SetupItemSlug } from "@reintersect/zero";
import type { AgentNounForms } from "$lib/preferences/types";
import { SETUP_ITEM_SLUGS } from "@reintersect/zero";

export type SetupItemId = SetupItemSlug;

export type SetupPart = "talk" | "decide" | "act";

export interface SetupItem {
  readonly id: SetupItemId;
  readonly label: string;
  readonly circle?: { readonly emoji: string; readonly name: string };
  readonly hint: string;
  readonly note?: string;
  readonly href: string;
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
  readonly ownPosts: number;
  readonly ownReplies: number;
  readonly ownDecisions: number;
  readonly domainClaimed: boolean;
  readonly usesPublicEmailDomain: boolean;
  readonly landingCircle: { readonly emoji: string; readonly name: string } | null;
  readonly landingPath: string;
  readonly skipped: readonly SetupItemId[];
  readonly agentNoun: AgentNounForms;
}

export const SETUP_ITEM_IDS: readonly SetupItemId[] = SETUP_ITEM_SLUGS;

export const SETUP_PARTS: readonly SetupPart[] = ["talk", "decide", "act"];

export const INVITES_PENDING_NOTE = "Invites sent. Waiting for the first person to join.";

const planItem = (signals: SetupSignals): SetupItem => ({
  id: "plan",
  label: "Connect your plan",
  hint: `Your own Claude or ChatGPT plan powers your ${signals.agentNoun.lowerPlural}`,
  href: "/onboarding/plan",
  done: signals.hasProvider,
  part: "act",
});

const connectorsItem = (signals: SetupSignals): SetupItem => ({
  id: "connectors",
  label: "Set up connectors",
  hint: `Notion, Drive, Figma and more for your ${signals.agentNoun.lowerPlural}`,
  href: "/onboarding/tools#connectors",
  done: signals.connectionCount > 0,
  part: "act",
});

const firstPostItem = (signals: SetupSignals): SetupItem => ({
  id: "first-post",
  label: `Create a conversation in ${signals.landingCircle?.name ?? "General"}`,
  ...(signals.landingCircle ? { circle: signals.landingCircle } : {}),
  hint: "Say hello where the whole team can see it",
  href: signals.landingPath,
  done: signals.ownPosts >= 1 || signals.ownReplies >= 1,
  part: "decide",
});

const decisionItem = (signals: SetupSignals): SetupItem => ({
  id: "decision",
  label: "Create a decision",
  hint: "Resolve a conversation and keep the reasoning",
  href: signals.landingPath,
  done: signals.ownDecisions >= 1,
  part: "decide",
});

const domainItem = (signals: SetupSignals): SetupItem => ({
  id: "domain",
  label: "Claim your domain",
  hint: "Anyone with your email domain joins on their own",
  href: "/onboarding/domain",
  done: signals.domainClaimed,
  part: "talk",
});

const ownerItems = (signals: SetupSignals): readonly SetupItem[] => [
  planItem(signals),
  {
    id: "invite",
    label: "Invite people",
    hint: "Bring the people you work with",
    ...(signals.pendingInvites > 0 && signals.memberCount <= 1
      ? { note: INVITES_PENDING_NOTE }
      : {}),
    href: "/onboarding/team",
    done: signals.pendingInvites > 0 || signals.memberCount > 1,
    part: "talk",
  },
  {
    id: "integrations",
    label: "Set up integrations",
    hint: "GitHub and Linear, wired into conversations",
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
