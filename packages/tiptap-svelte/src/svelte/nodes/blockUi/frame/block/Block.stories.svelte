<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect } from "storybook/test";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    actions,
    BOLD,
    block,
    CODE,
    columns,
    footer,
    header,
    icon,
    isoFromNow,
    line,
    node,
    STORY_HOST,
    section,
    status,
    text,
    time,
    uiText,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Frame/Block",
    component: BlockUiStoryHarness,
  });

  const DEPLOY = block(
    "web v2.4.0 promoted to production after a clean canary",
    header({
      title: [text("web v2.4.0 to production")],
      href: "https://deploys.example.com/acme/web/dpl_42",
      leading: [icon("rocket")],
      trailing: [time(isoFromNow(-4 * 60_000), "relative")],
    }),
    uiText(
      undefined,
      text("Promoted after a "),
      text("clean canary", [BOLD]),
      text(" on "),
      text("iad1", [CODE]),
      text(". Error rate held at 0.2% for the full 25% window."),
    ),
    columns(
      [line("Build", { muted: true }), uiText(undefined, node("uiDuration", { ms: 252_000 }))],
      [line("Functions", { muted: true }), line("38 deployed")],
    ),
    section(
      { handle: "s:history", title: "History", collapsed: true },
      line("Built from main at 4f1c2e9."),
      line("Promoted to staging, then to 25% of production traffic."),
    ),
    actions("Open deploy", "View logs"),
    footer(uiText(undefined, text("Synced "), time(isoFromNow(-60_000), "relative"))),
  );

  const MINIMAL = block("Standup notes saved", line("Standup notes were saved to the team space."));

  const STATUS_CARD = block(
    "Nightly ledger job succeeded",
    header({
      title: [text("Nightly ledger job")],
      leading: [status("success")],
      trailing: [time(isoFromNow(-34 * 60_000), "relative")],
    }),
  );

  const LONG = block(
    "A long incident summary used to check wrapping",
    header({
      title: [
        text(
          "Customers on the EU cluster could not export invoices between 09:00 and 11:30 because the export worker kept restarting",
        ),
      ],
      leading: [icon("triangle-alert", { tone: "warning", label: "Incident" })],
      trailing: [status("running", "Investigating")],
    }),
    line(
      "Supercalifragilisticexpialidocious-identifiers-like-this-one-never-break-on-their-own-so-the-block-has-to-break-them-for-us. The export worker restarted 214 times; queue depth peaked at 18,402 jobs before the rollback finished.",
    ),
    footer(line("Reported by the on-call rotation for billing, payments and invoicing")),
  );

  const STUCK_CHART = node("uiChart", {
    kind: "bar",
    title: "Where demo users get stuck",
    unit: "users",
    series: [
      {
        name: "Users",
        points: [
          { label: "Signed up", value: 412 },
          { label: "Connected Slack", value: 268 },
          { label: "Created a circle", value: 174 },
          { label: "Invited a teammate", value: 61 },
          { label: "First decision", value: 38 },
        ],
      },
    ],
  });

  const STUCK = block(
    "Most demo users drop between creating a circle and inviting a teammate",
    STUCK_CHART,
  );

  const STUCK_WITH_FOOTER = block(
    "Most demo users drop between creating a circle and inviting a teammate",
    STUCK_CHART,
    footer(line("From the last 30 days of demo signups")),
  );

  const AGENT_HOST = { attribution: { name: "Reintersect", system: true } };

  const dropsAttribution = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(canvasElement.querySelector("[data-block-attribution]")).toBeNull();
    await expect(canvasElement.querySelector("[data-type='uiBlock'] > footer")).toBeNull();
  };

  const keepsAuthorFooter = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const footerElement = canvasElement.querySelector("[data-type='uiBlock'] > footer");

    await expect(footerElement?.textContent).toContain("From the last 30 days of demo signups");
    await expect(canvasElement.querySelector("[data-block-attribution]")).toBeNull();
  };

  const UNSUPPORTED = {
    type: "uiBlock",
    attrs: { catalog: 1, summary: "Unknown nodes leave no gap" },
    content: [
      line("The next node is unknown to this version."),
      node("uiUnknownThing", { color: "#ff00ff" }),
      line("Spacing continues as if it were never there."),
    ],
  };
</script>

<Story name="Deploy summary" args={{ tree: DEPLOY }} />
<Story name="Deploy summary, light" args={{ tree: DEPLOY, theme: "light" }} />
<Story name="Deploy summary, dark" args={{ tree: DEPLOY, theme: "dark" }} />
<Story name="In a reply thread" args={{ tree: DEPLOY, surface: "thread" }} />
<Story name="In a reply thread, dark" args={{ tree: DEPLOY, surface: "thread", theme: "dark" }} />
<Story name="Narrow" args={{ tree: DEPLOY, width: "narrow" }} />
<Story name="Header only" args={{ tree: STATUS_CARD }} />
<Story name="Minimal" args={{ tree: MINIMAL }} />
<Story name="Long content" args={{ tree: LONG }} />
<Story name="Long content, narrow" args={{ tree: LONG, width: "narrow" }} />
<Story
  name="App without an icon"
  args={{ tree: MINIMAL, host: { attribution: { name: "Fieldnotes" } } }}
/>
<Story
  name="Linked attribution"
  args={{
    tree: MINIMAL,
    host: {
      attribution: { ...STORY_HOST.attribution, name: "Acme Deploys", href: "#integrations" },
    },
  }}
/>
<Story
  name="Long app and workspace names, narrow"
  args={{
    tree: MINIMAL,
    width: "narrow",
    host: {
      attribution: {
        name: "Acme Deploys for Platform Engineering and Release Management",
        workspace: "Northwind Traders International Holdings",
      },
    },
  }}
/>
<Story name="Unknown app" args={{ tree: MINIMAL, host: {} }} />
<Story
  name="From a developer's test install"
  args={{ tree: DEPLOY, host: { ...STORY_HOST, fromDevInstall: true } }}
/>
<Story
  name="From a developer's test install, narrow"
  args={{ tree: MINIMAL, width: "narrow", host: { ...STORY_HOST, fromDevInstall: true } }}
/>
<Story
  name="Bare inside a host card"
  args={{ tree: DEPLOY, host: { ...STORY_HOST, bare: true } }}
/>
<Story name="Unsupported node" args={{ tree: UNSUPPORTED }} />
<Story
  name="Agent block (no attribution), light"
  args={{ tree: STUCK, host: AGENT_HOST, theme: "light" }}
  play={dropsAttribution}
/>
<Story
  name="Agent block (no attribution), dark"
  args={{ tree: STUCK, host: AGENT_HOST, theme: "dark" }}
  play={dropsAttribution}
/>
<Story name="App block with a chart, light" args={{ tree: STUCK, theme: "light" }} />
<Story name="App block with a chart, dark" args={{ tree: STUCK, theme: "dark" }} />
<Story
  name="Agent block with an author footer"
  args={{ tree: STUCK_WITH_FOOTER, host: AGENT_HOST }}
  play={keepsAuthorFooter}
/>
