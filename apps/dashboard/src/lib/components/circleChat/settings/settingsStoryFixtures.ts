import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
import type { CircleChatConversationByIdRow, CircleChatStatusRow } from "@reintersect/zero";

export const SETTINGS_STORY_TEAM = {
  id: "team-launch",
  slug: "launch",
  name: "Launch",
  emoji: "🚀",
};

const CREATED_AT = Date.UTC(2026, 9, 1, 9, 0, 0);

interface StatusOptions {
  readonly id: string;
  readonly phase: ConversationPhase;
  readonly label: string;
  readonly position: number;
  readonly icon?: CircleStatusIcon;
  readonly proposed?: boolean;
  readonly examples?: ReadonlyArray<string>;
}

const status = (options: StatusOptions): CircleChatStatusRow => ({
  id: `status-${options.id}`,
  teamId: SETTINGS_STORY_TEAM.id,
  phase: options.phase,
  label: options.label,
  icon: options.icon ?? null,
  state: options.proposed ? "proposed" : "active",
  examplePostIds: [...(options.examples ?? [])],
  position: options.position,
  reviewedByMemberId: options.proposed ? null : "member-ada",
  reviewedAt: options.proposed ? null : CREATED_AT,
  proposedLabel: null,
  requestKey: null,
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
});

export const STORY_ACTIVE_STATUSES = [
  status({ id: "needs-spec", phase: "discussing", label: "Needs a spec", position: 1 }),
  status({
    id: "legal",
    phase: "waiting",
    label: "Waiting on legal",
    position: 2,
    icon: "scale",
  }),
  status({
    id: "review",
    phase: "doing",
    label: "In review",
    position: 3,
    icon: "git-pull-request",
  }),
  status({ id: "shipping", phase: "doing", label: "Shipping", position: 4, icon: "rocket" }),
  status({ id: "shipped", phase: "done", label: "Shipped", position: 5, icon: "package" }),
];

export const STORY_PROPOSALS = [
  status({
    id: "blocked-design",
    phase: "waiting",
    label: "Blocked on design",
    position: 6,
    proposed: true,
    examples: ["post-onboarding", "post-pricing", "post-empty-states", "post-settings"],
  }),
  status({
    id: "qa",
    phase: "doing",
    label: "In QA",
    position: 7,
    proposed: true,
    examples: ["post-sso", "post-typing", "post-status-page"],
  }),
];

export const STORY_LONG_STATUS_LABEL =
  "Waiting on legal review from Northwind's procurement team before the pilot";

export const STORY_LONG_STATUSES = [
  status({
    id: "procurement",
    phase: "waiting",
    label: STORY_LONG_STATUS_LABEL,
    position: 8,
    icon: "scale",
  }),
  status({
    id: "security-review",
    phase: "doing",
    label: "Security review with the customer's infosec team and their auditors",
    position: 9,
    proposed: true,
    examples: ["post-sso", "post-typing", "post-status-page"],
  }),
];

type ExampleConversation = Pick<CircleChatConversationByIdRow, "id" | "titleText">;

export const STORY_EXAMPLE_CONVERSATIONS: ReadonlyArray<ExampleConversation> = [
  { id: "post-onboarding", titleText: "Onboarding checklist copy" },
  { id: "post-pricing", titleText: "Drop the annual toggle on pricing" },
  { id: "post-empty-states", titleText: "Empty states for Files" },
  { id: "post-settings", titleText: "Settings page density" },
  { id: "post-sso", titleText: "SSO doc for Hexclave" },
  { id: "post-typing", titleText: "Typing indicators acting weird" },
  { id: "post-status-page", titleText: "Status page vendor" },
];
