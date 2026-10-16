import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeAttrs } from "./storyTrees.ts";
import { actions, block, button, choice, choiceGroup, line, node } from "./storyTrees.ts";

export const TOGGLES = block(
  "Deploy notifications",
  node("uiToggle", {
    input: "notify",
    label: "Notify me when this deploy finishes",
    description: "Sends you an inbox notification and a push.",
    scope: "viewer",
  }),
  node("uiToggle", {
    input: "autoPromote",
    label: "Promote automatically after the canary",
    scope: "shared",
    value: true,
    onChange: { ref: "a0" },
  }),
);

const ENVIRONMENTS = [
  { value: "preview", label: "Preview", group: "Non-production" },
  { value: "staging", label: "Staging", group: "Non-production" },
  { value: "production", label: "Production", group: "Production" },
  { value: "production-eu", label: "Production (EU)", group: "Production" },
];

export const SELECTS = block(
  "Promote a build",
  node("uiSelect", {
    input: "environment",
    label: "Environment",
    placeholder: "Choose an environment",
    scope: "shared",
    options: ENVIRONMENTS,
    value: "staging",
    onChange: { ref: "a0" },
  }),
  node("uiSelect", {
    input: "service",
    label: "Service",
    placeholder: "Search services",
    scope: "viewer",
    search: { ref: "a1" },
  }),
);

export const TEXT_INPUTS = block(
  "Report a problem",
  node("uiTextInput", {
    input: "title",
    label: "Title",
    placeholder: "Checkout fails on Safari",
    required: true,
  }),
  node("uiTextInput", {
    input: "details",
    label: "What happened?",
    placeholder: "Steps, what you expected, what you saw",
    multiline: true,
    maxLength: 120,
    value:
      "Paying with Apple Pay on Safari 18 spins forever after the sheet closes. Firefox and Chrome work fine.",
  }),
);

export const DATE_PICKERS = block(
  "Schedule the maintenance window",
  node("uiDateTimePicker", {
    input: "day",
    label: "Day",
    mode: "date",
    min: "2026-10-05",
    max: "2026-10-31",
  }),
  node("uiDateTimePicker", {
    input: "start",
    label: "Starts at",
    mode: "datetime",
    value: "2026-10-12T21:00:00.000Z",
  }),
);

export const FORM = block(
  "Set the release deadline",
  node("uiForm", { action: { ref: "a0" } }, [
    node("uiTextInput", {
      input: "reason",
      label: "Reason",
      placeholder: "Why the deadline moves",
      required: true,
    }),
    node("uiDateTimePicker", {
      input: "deadline",
      label: "Deadline",
      mode: "datetime",
      required: true,
    }),
    node("uiSelect", {
      input: "owner",
      label: "Owner",
      scope: "shared",
      options: [
        { value: "ada", label: "Ada Lovelace" },
        { value: "grace", label: "Grace Hopper" },
      ],
    }),
    node("uiToggle", {
      input: "notify",
      label: "Tell the release channel",
      scope: "shared",
      value: true,
    }),
    actions(button({ buttonType: "submit", label: "Save deadline" })),
  ]),
);

const tab = (attrs: NodeAttrs, ...content: ReadonlyArray<BlockUiNode>) =>
  node("uiTab", attrs, content);

export const TABS = block(
  "Pull request #182 checks",
  node("uiTabs", { label: "Pull request details" }, [
    tab(
      { label: "Checks", icon: "list-checks", count: 12 },
      node("uiRow", undefined, [
        line("11 passed, 1 running."),
        button({ buttonType: "action", label: "Re-run failed", action: { ref: "a0" } }),
      ]),
    ),
    tab({ label: "Files", icon: "file", count: 4 }, line("4 files changed, 120 additions.")),
    tab(
      { label: "Review", icon: "users" },
      choiceGroup(
        {
          input: "review",
          label: "Your review",
          appearance: "segmented",
          scope: "viewer",
          results: "none",
        },
        choice("approve", "Approve"),
        choice("changes", "Request changes"),
      ),
    ),
  ]),
);

export const TABS_OVERFLOW = block(
  "Release v2.4.0 details",
  node("uiTabs", { label: "Release details" }, [
    tab({ label: "Overview", icon: "rocket" }, line("Ships the new checkout and two fixes.")),
    tab({ label: "Checks", icon: "list-checks", count: 18_402 }, line("All 18,402 checks passed.")),
    tab({ label: "Files changed", icon: "file", count: 46 }, line("46 files changed.")),
    tab({ label: "Reviewers", icon: "users", count: 3 }, line("Ada, Grace and Alan approved.")),
    tab({ label: "Deployments", icon: "git-pull-request" }, line("Staging and production.")),
    tab({ label: "Release notes for customers" }, line("Checkout no longer spins on Safari.")),
  ]),
);

export const FORM_WITH_ROOT_ZONE = block(
  "Release deadline",
  line("The release train leaves on Friday."),
  node("uiForm", { action: { ref: "a0" } }, [
    node("uiTextInput", { input: "reason", label: "Reason to move it", required: true }),
    actions(button({ buttonType: "submit", label: "Move deadline" })),
  ]),
  actions(
    button({ buttonType: "action", label: "Keep Friday", action: { ref: "a1" } }),
    button({ buttonType: "link", label: "Open the train", href: "https://example.com/train" }),
  ),
);
