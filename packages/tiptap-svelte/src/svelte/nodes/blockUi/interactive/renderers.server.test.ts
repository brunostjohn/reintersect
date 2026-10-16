import type { ComponentProps } from "svelte";
import type { IntegrationBlockActionsAdapter } from "#svelte/nodes/blockUi/context/index.ts";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import Harness from "./BlockUiInteractiveHarness.test.svelte";
import { actions, block, button, choice, choiceGroup, line, node } from "./stories/storyTrees.ts";

const TREE = block(
  "Deploy web v2.4.0",
  line("Canary is healthy."),
  choiceGroup(
    {
      input: "rating",
      label: "How did it go?",
      appearance: "list",
      scope: "viewer",
      results: "integration",
    },
    choice("good", "Good", { count: 3 }),
    choice("bad", "Bad", { count: 1 }),
  ),
  node("uiSelect", {
    input: "env",
    label: "Environment",
    scope: "shared",
    options: [
      { value: "staging", label: "Staging" },
      { value: "production", label: "Production" },
    ],
    value: "production",
  }),
  node("uiToggle", { input: "notify", label: "Notify me", scope: "viewer" }),
  node("uiForm", { action: { ref: "a2" } }, [
    node("uiTextInput", { input: "reason", label: "Reason", required: true }),
    actions(button({ buttonType: "submit", label: "Save" })),
  ]),
  node("uiTabs", { label: "Details" }, [
    node("uiTab", { label: "Checks", count: 2 }, [line("All green.")]),
    node("uiTab", { label: "Files" }, [line("Two files changed.")]),
  ]),
  actions(
    button({ buttonType: "action", label: "Promote", action: { ref: "a0" } }),
    button({ buttonType: "link", label: "Open deploy", href: "https://example.com/deploys/42" }),
    button({ buttonType: "copy", label: "Copy id", copy: "dpl_1" }),
    node("uiMenu", { label: "More" }, [
      node("uiMenuItem", { itemType: "action", label: "Pause", action: { ref: "a1" } }),
      node("uiMenuItem", { itemType: "action", label: "Resume", action: { ref: "a2" } }),
    ]),
  ),
);

const ACTIONS: IntegrationBlockActionsAdapter = {
  dispatch: () => Promise.resolve({ status: "completed" }),
  setViewerValue: () => undefined,
  reopen: () => undefined,
  searchOptions: () => Promise.resolve({ status: "completed", options: [] }),
};

const ICON_ONLY = block(
  "Rollout",
  node("uiRow", undefined, [
    line("Staging key rotated."),
    button({
      buttonType: "copy",
      label: "Copy key id",
      icon: "copy",
      iconOnly: true,
      copy: "key_7f2",
    }),
  ]),
  actions(
    button({ buttonType: "action", label: "Promote", action: { ref: "a0" } }),
    button({
      buttonType: "action",
      label: "Pause rollout",
      icon: "pause",
      iconOnly: true,
      action: { ref: "a1" },
    }),
  ),
);

const renderTree = (props: Partial<ComponentProps<typeof Harness>>) =>
  render(Harness, { props: { tree: TREE, ...props } }).body;

const buttonClassOf = (html: string, label: string) =>
  new RegExp(`<button[^>]*class="([^"]*)"(?:(?!</button>)[\\s\\S])*?${label}`, "u").exec(
    html,
  )?.[1] ?? "";

const classTokens = (html: string, label: string) => buttonClassOf(html, label).split(/\s+/u);

describe("interactive block UI renderers on the server", () => {
  it("keeps only links, copy buttons and read-only results in static mode", () => {
    const html = renderTree({ mode: { kind: "static" } });

    expect(html).toContain('href="https://example.com/deploys/42"');
    expect(html).toContain("Copy id");
    expect(html).not.toContain("Promote");
    expect(html).not.toContain("More");
    expect(html).not.toContain("Notify me");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<input");
    expect(html).toContain("How did it go?");
    expect(html).toContain("transform: scaleX(0.75)");
    expect(html).toContain("Production");
    expect(html).toMatch(/<h4[^>]*>[\s\S]*Checks[\s\S]*<\/h4>/u);
    expect(html).toContain("Two files changed.");
    expect(html).not.toContain('role="tablist"');
    expect(html).toMatch(/<a[^>]*data-role="primary"[^>]*>[\s\S]*?Open deploy/u);
  });

  it("disables writes and explains why when the viewer cannot act", () => {
    const html = renderTree({
      mode: { kind: "cannot-act", reason: "Only circle members can act" },
    });

    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>[\s\S]*?Promote/u);
    expect(html).toContain("Only circle members can act");
    expect(html).toMatch(/<fieldset[^>]*disabled/u);
    expect(html).toMatch(/<input[^>]*disabled/u);
    expect(html).toContain('role="tablist"');
  });

  it("says a final block is closed even in interactive mode", () => {
    const html = renderTree({ final: true });

    expect(html).toContain("This block is closed");
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>[\s\S]*?Promote/u);
  });

  it("renders live controls when the viewer can act", () => {
    const html = renderTree({ actions: ACTIONS });

    expect(html).not.toContain('aria-disabled="true"');
    expect(html).not.toMatch(/\sdisabled[\s>=]/u);
    expect(html).toMatch(/<button[^>]*data-role="primary"[^>]*>[\s\S]*?Promote/u);
    expect(html.match(/data-role="primary"/gu)).toHaveLength(1);
    expect(html).toMatch(/<form[^>]*novalidate/u);
    expect(html).toContain('aria-required="true"');
    expect(html).toContain('role="switch"');
  });

  it("keeps icon-only buttons at least a full target wide in zones and rows", () => {
    const html = render(Harness, { props: { tree: ICON_ONLY, actions: ACTIONS } }).body;
    const zoneButton = classTokens(html, "Pause rollout");
    const rowButton = classTokens(html, "Copy key id");

    expect(zoneButton).toContain("min-w-8");
    expect(zoneButton).toContain("w-full");
    expect(rowButton).toContain("min-w-7");
    expect(rowButton).toContain("shrink-0");
  });
});
