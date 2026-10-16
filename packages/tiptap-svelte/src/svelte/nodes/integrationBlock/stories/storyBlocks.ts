import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { IntegrationBlockAudienceSlot } from "#svelte/nodes/blockUi/context/index.ts";
import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
import {
  block,
  CODE,
  header,
  icon,
  line,
  node,
  STORY_APP_ICON_URL,
  text,
} from "#svelte/nodes/blockUi/frame/storyTree.ts";
import { actions, button } from "#svelte/nodes/blockUi/interactive/stories/storyTrees.ts";

export const STORY_BLOCK_ID = "block_story";

export const STORY_APP: BlockUiAttribution = {
  name: "Acme Deploys",
  iconUrl: STORY_APP_ICON_URL,
};

export const DEPLOY_ATTRS: IntegrationBlockAttrs = {
  blockId: STORY_BLOCK_ID,
  appId: "app_acme",
  blockType: "deploy",
  title: "Deploy web v2.4.0",
  summary: "web v2.4.0 is on canary and waiting to be promoted to production.",
};

export const DEPLOY_TREE = block(
  DEPLOY_ATTRS.summary,
  header({
    title: [text("Deploy web v2.4.0")],
    leading: [icon("rocket")],
    trailing: [node("uiStatus", { state: "running", label: "Canary" })],
  }),
  node("uiFacts", undefined, [
    node("uiFact", { label: "Environment" }, [text("Production")]),
    node("uiFact", { label: "Commit" }, [text("4f1c2e9", [CODE])]),
  ]),
  line("Canary has been healthy for 30 minutes. Promote when ready."),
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
    button({ buttonType: "action", label: "Roll back", icon: "rotate-ccw", action: { ref: "a1" } }),
    button({
      buttonType: "link",
      label: "Open in Vercel",
      icon: "external-link",
      href: "https://vercel.com/acme/web/deployments/42",
    }),
    button({
      buttonType: "copy",
      label: "Copy deploy id",
      icon: "copy",
      copy: "dpl_8Hk2Qm",
    }),
  ),
  node("uiFooter", undefined, [line("Started by Ada Lovelace")]),
);

export const SHIPPED_TREE = block(
  "web v2.4.0 shipped to production.",
  header({
    title: [text("Deploy web v2.4.0")],
    leading: [icon("rocket")],
    trailing: [node("uiStatus", { state: "success", label: "Shipped" })],
  }),
  line("Promoted by Grace Hopper. Every region is on the new build."),
  actions(
    button({ buttonType: "action", label: "Roll back", icon: "rotate-ccw", action: { ref: "a0" } }),
    button({
      buttonType: "link",
      label: "Open in Vercel",
      icon: "external-link",
      href: "https://vercel.com/acme/web/deployments/42",
    }),
  ),
);

export const CHECKLIST_ATTRS: IntegrationBlockAttrs = {
  blockId: STORY_BLOCK_ID,
  appId: "app_acme",
  blockType: "checklist",
  title: "Release checklist",
  summary: "Release checklist for web v2.4.0 with a rollback plan for admins.",
};

export const CHECKLIST_TREE = block(
  CHECKLIST_ATTRS.summary,
  header({ title: [text("Release checklist")] }),
  line("QA signed off on Friday. Docs and the changelog are ready."),
  node("uiAudienceSlot", { slot: "slot_admins" }),
  node("uiSection", { title: "Notes" }, [
    line("Ship after the Monday standup."),
    node("uiAudienceSlot", { slot: "slot_creator" }),
  ]),
);

export const CHECKLIST_SLOTS: ReadonlyArray<IntegrationBlockAudienceSlot> = [
  {
    slot: "slot_admins",
    tree: block(
      "Rollback plan",
      node("uiCallout", { tone: "warning", title: "Rollback plan" }, [
        line("Roll back from the deploy block if error rates pass 2%."),
      ]),
    ),
  },
  {
    slot: "slot_creator",
    tree: block("Private note", line("Only you see this note.", { muted: true })),
  },
];
