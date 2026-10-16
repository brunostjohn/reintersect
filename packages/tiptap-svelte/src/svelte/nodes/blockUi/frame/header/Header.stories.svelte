<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    badge,
    block,
    header,
    icon,
    isoFromNow,
    line,
    person,
    status,
    text,
    time,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Frame/Header",
    component: BlockUiStoryHarness,
  });

  const BODY = line("Assigned to the platform team. Next review on Thursday.");

  const TITLE_ONLY = block(
    "Quarterly access review is due",
    header({ title: [text("Quarterly access review")] }),
    BODY,
  );

  const LINKED = block(
    "Pull request 1944 is open with two failing checks",
    header({
      title: [text("Review tab with line comments #1944")],
      href: "https://code.example.com/acme/app/pull/1944",
      leading: [icon("git-pull-request", { label: "Pull request" })],
      trailing: [time(isoFromNow(-2 * 3_600_000), "relative")],
    }),
    BODY,
  );

  const withHeader = (title: string, options: Omit<Parameters<typeof header>[0], "title">) =>
    block(title, header({ title: [text(title)], ...options }), BODY);

  const PERSON_LEADING = withHeader("Review requested by Grace Hopper", {
    leading: [person("Grace Hopper")],
  });

  const STATUS_LEADING = withHeader("Nightly build", {
    leading: [status("failure", "Build broke")],
    trailing: [time(isoFromNow(-5 * 60_000), "relative")],
  });

  const RUNNING_LEADING = withHeader("Deploying web v2.4.1", { leading: [status("running")] });

  const APP_LEADING = withHeader("Weekly deploy digest", {
    leading: [icon("app", { label: "Acme Deploys" })],
    trailing: [text("12 deploys")],
  });

  const BADGE_TRAILING = withHeader("Checkout latency", {
    leading: [icon("activity")],
    trailing: [badge({ label: "Degraded", tone: "warning" })],
  });

  const DURATION_TRAILING = withHeader("Ledger rebuild", {
    trailing: [{ type: "uiDuration", attrs: { ms: 252_000 } }],
  });

  const LONG_TITLE = block(
    "A header whose title has to wrap",
    header({
      title: [
        text(
          "Migrate every billing webhook consumer to the signed v2 envelope before the legacy endpoint is switched off",
        ),
      ],
      href: "https://tickets.example.com/BILL-2231",
      leading: [icon("ticket")],
      trailing: [status("warning", "Due in 3 days")],
    }),
    BODY,
  );

  const LONG_CHIP = block(
    "A long trailing chip next to a long title",
    header({
      title: [text("Checkout latency on the EU cluster is above its objective")],
      trailing: [badge({ label: "Quarterly revenue reconciliation", tone: "danger" })],
    }),
    BODY,
  );
</script>

<Story name="Title only" args={{ tree: TITLE_ONLY }} />
<Story name="Linked header" args={{ tree: LINKED }} />
<Story name="Linked header, dark" args={{ tree: LINKED, theme: "dark" }} />
<Story name="Person leading" args={{ tree: PERSON_LEADING }} />
<Story name="Status leading and time trailing" args={{ tree: STATUS_LEADING }} />
<Story name="Status leading, dark" args={{ tree: STATUS_LEADING, theme: "dark" }} />
<Story name="Running status leading" args={{ tree: RUNNING_LEADING }} />
<Story name="App icon leading and text trailing" args={{ tree: APP_LEADING }} />
<Story
  name="App icon fallback"
  args={{ tree: APP_LEADING, host: { attribution: { name: "Acme Deploys" } } }}
/>
<Story name="Badge trailing" args={{ tree: BADGE_TRAILING }} />
<Story name="Duration trailing" args={{ tree: DURATION_TRAILING }} />
<Story name="Long title" args={{ tree: LONG_TITLE }} />
<Story name="Long title, narrow" args={{ tree: LONG_TITLE, width: "narrow" }} />
<Story name="Long trailing chip, narrow" args={{ tree: LONG_CHIP, width: "narrow" }} />
<Story name="Heading base 2" args={{ tree: TITLE_ONLY, host: { headingBase: 2 } }} />
