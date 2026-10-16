import type { IntegrationBlockAudienceSlot } from "#svelte/nodes/blockUi/context/index.ts";
import type { NodeAttrs } from "./storyTrees.ts";
import { actions, block, button, line, node } from "./storyTrees.ts";

const DEPLOY_INTRO = line("Canary has been healthy for 30 minutes. Promote when ready.");

const menuItem = (attrs: NodeAttrs) => node("uiMenuItem", attrs);

const audienceSlot = (slot: string) => node("uiAudienceSlot", { slot });

export const DEPLOY_ACTIONS = block(
  "Deploy web v2.4.0 to production",
  DEPLOY_INTRO,
  actions(
    button({
      buttonType: "action",
      label: "Promote",
      icon: "rocket",
      action: { ref: "a0" },
      confirm: {
        title: "Promote web v2.4.0 to production?",
        body: "Every customer gets this build within five minutes.",
      },
    }),
    button({
      buttonType: "action",
      label: "Roll back",
      icon: "rotate-ccw",
      intent: "destructive",
      action: { ref: "a1" },
      confirm: {
        title: "Roll back web v2.4.0?",
        body: "Production goes back to v2.3.9 and the canary stops.",
      },
    }),
    button({
      buttonType: "link",
      label: "Open in Vercel",
      icon: "external-link",
      href: "https://vercel.com/acme/web/deployments/42",
    }),
    button({ buttonType: "copy", label: "Copy deploy id", icon: "copy", copy: "dpl_8Hk2Qm" }),
  ),
);

export const ZONE_ROLES = block(
  "Pull request #182 ready to merge",
  line("All checks passed. Two approvals."),
  actions(
    button({
      buttonType: "action",
      label: "Delete branch",
      icon: "trash",
      intent: "destructive",
      action: { ref: "a0" },
      confirm: { title: "Delete fix/login-loop?", body: "The branch can't be restored here." },
    }),
    button({ buttonType: "action", label: "Merge", icon: "git-merge", action: { ref: "a1" } }),
    button({
      buttonType: "link",
      label: "Open pull request",
      href: "https://github.com/acme/web/pull/182",
    }),
    button({
      buttonType: "action",
      label: "Pause auto-merge",
      icon: "pause",
      iconOnly: true,
      action: { ref: "a2" },
    }),
    node("uiMenu", { label: "More" }, [
      menuItem({ itemType: "action", label: "Request review", action: { ref: "a3" } }),
      menuItem({ itemType: "copy", label: "Copy branch", copy: "fix/login-loop" }),
    ]),
  ),
);

export const LONG_LABELS = block(
  "Approve the production rollout",
  line("Three regions are waiting on your call."),
  actions(
    button({
      buttonType: "action",
      label: "Approve rollout to production EU",
      action: { ref: "a0" },
    }),
    button({
      buttonType: "action",
      label: "Approve rollout to production US",
      action: { ref: "a1" },
    }),
    button({ buttonType: "action", label: "Hold every region", action: { ref: "a2" } }),
  ),
);

export const ROW_ACCESSORIES = block(
  "Staging signing key",
  node("uiRow", undefined, [
    line("Rotate the staging signing key now?"),
    button({ buttonType: "action", label: "Rotate key", icon: "key", action: { ref: "a0" } }),
    button({
      buttonType: "copy",
      label: "Copy key id",
      icon: "copy",
      iconOnly: true,
      copy: "key_staging_7f2",
    }),
  ]),
);

export const ACTIONS_WITH_LINKS_ONLY = block(
  "Pull request #182 merged",
  line("Merged into main by Grace."),
  actions(
    button({
      buttonType: "link",
      label: "View pull request",
      href: "https://github.com/acme/web/pull/182",
    }),
    button({ buttonType: "copy", label: "Copy branch", copy: "fix/login-loop" }),
  ),
);

export const TOGGLE_SECTION = block(
  "Deploy with collapsible settings",
  line("Production deploys run every weekday at 10:00."),
  node("uiSection", { handle: "s:settings", title: "Settings", collapsed: true }, [
    line("Deploy window: weekdays, 10:00 to 16:00 Dublin time."),
  ]),
  actions(
    button({ buttonType: "toggle", label: "Settings", icon: "settings", section: "s:settings" }),
  ),
);

export const MENU = block(
  "Incident INC-2041 options",
  line("Checkout latency above 2s for 12% of requests."),
  actions(
    node("uiMenu", { label: "Incident actions", icon: "flame" }, [
      menuItem({ itemType: "action", label: "Acknowledge", icon: "check", action: { ref: "a0" } }),
      menuItem({
        itemType: "action",
        label: "Escalate to on-call",
        icon: "megaphone",
        action: { ref: "a1" },
      }),
      node("uiMenuSeparator"),
      menuItem({
        itemType: "link",
        label: "Open in PagerDuty",
        href: "https://acme.pagerduty.com/incidents/2041",
      }),
      menuItem({ itemType: "copy", label: "Copy incident id", icon: "copy", copy: "INC-2041" }),
      node("uiMenuSeparator"),
      menuItem({
        itemType: "action",
        label: "Resolve incident",
        icon: "circle-check",
        intent: "destructive",
        action: { ref: "a2" },
        confirm: {
          title: "Resolve INC-2041?",
          body: "Responders stop getting pages for this incident.",
        },
      }),
    ]),
  ),
);

export const ONE_ITEM_MENU = block(
  "Access request from Linus",
  line("Linus asked for admin access to the billing workspace."),
  actions(
    button({ buttonType: "action", label: "Approve", action: { ref: "a0" } }),
    node("uiMenu", { label: "More" }, [
      menuItem({ itemType: "copy", label: "Copy request id", copy: "req_4410" }),
    ]),
  ),
);

export const APPROVAL_ACTIONS = block(
  "Access request from Linus",
  line("Linus asked for admin access to the billing workspace."),
  actions(
    button({ buttonType: "action", label: "Approve", action: { ref: "a0" } }),
    button({ buttonType: "action", label: "Deny", action: { ref: "a1" } }),
  ),
);

export const AUDIENCE_ZONE = block(
  "Pull request #182 ready to merge",
  line("Maintainers can merge from here."),
  actions(
    audienceSlot("maintainers"),
    button({
      buttonType: "link",
      label: "Open pull request",
      href: "https://github.com/acme/web/pull/182",
    }),
  ),
);

export const HIDDEN_ZONE = block(
  "Pull request #182 ready to merge",
  line("Only maintainers get actions on this block."),
  actions(audienceSlot("maintainers")),
);

export const MAINTAINER_SLOTS: ReadonlyArray<IntegrationBlockAudienceSlot> = [
  {
    slot: "maintainers",
    tree: block(
      "Maintainer actions",
      button({ buttonType: "action", label: "Merge", icon: "git-merge", action: { ref: "a0" } }),
    ),
  },
];
