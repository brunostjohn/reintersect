<script module lang="ts">
  import type { WorkspacePublicRecap } from "$lib/components/publicLinks/types";
  import type { PublicLinkRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array, DateTime } from "effect";
  import { expect, userEvent, within } from "storybook/test";
  import WorkspacePublicLinksPlayground from "./WorkspacePublicLinksPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace public links",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const NOW = Date.now();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  const PRODUCT = { slug: "product", name: "Product", emoji: "🦊" };
  const GROWTH = { slug: "growth", name: "Growth and partnerships with a long name", emoji: "🌱" };

  const ANA = {
    id: "member-ana",
    user: { name: "Ana Kim", image: null, imageTransformedAt: null },
  };
  const THEO = {
    id: "member-theo",
    user: { name: "Theo Laurent", image: null, imageTransformedAt: null },
  };
  const PRIYA = {
    id: "member-priya",
    user: { name: "Priya Raman-Castellanos", image: null, imageTransformedAt: null },
  };

  const token = (seed: string) => seed.padEnd(43, "x");

  const LINKS: ReadonlyArray<PublicLinkRow> = [
    {
      id: "link-passport",
      kind: "passport",
      token: token("passport"),
      title: PRIYA.user.name,
      postId: null,
      agentConversationId: null,
      passportMemberId: PRIYA.id,
      createdAt: NOW - 6 * DAY,
      snapshotAt: NOW - 50 * MINUTE,
      team: null,
      createdBy: PRIYA,
    },
    {
      id: "link-post",
      kind: "post",
      token: token("post"),
      title: "Pricing for the beta cohort",
      postId: "post-1",
      agentConversationId: null,
      createdAt: NOW - 2 * DAY,
      snapshotAt: NOW - 2 * HOUR,
      team: PRODUCT,
      createdBy: ANA,
    },
    {
      id: "link-private-decision",
      kind: "decision",
      token: token("private"),
      title: "Hire a second support engineer before the launch",
      postId: "post-2",
      agentConversationId: null,
      createdAt: NOW - 5 * HOUR,
      snapshotAt: NOW - 5 * HOUR,
      team: null,
      createdBy: PRIYA,
    },
    {
      id: "link-chat",
      kind: "agentChat",
      token: token("chat"),
      title: "Draft a migration plan for the billing tables",
      postId: null,
      agentConversationId: "conversation-1",
      createdAt: NOW - 3 * DAY,
      snapshotAt: NOW - 3 * DAY,
      team: null,
      createdBy: THEO,
    },
    {
      id: "link-story",
      kind: "story",
      token: token("story"),
      title: "Mobile app launch",
      postId: null,
      agentConversationId: null,
      storyId: "story-1",
      createdAt: NOW - 4 * DAY,
      snapshotAt: NOW - 25 * MINUTE,
      team: PRODUCT,
      createdBy: ANA,
    },
    {
      id: "link-long",
      kind: "post",
      token: token("long"),
      title:
        "What we learned from the first forty customer calls about onboarding, pricing pages, the trial length and why people stall on day three",
      postId: "post-3",
      agentConversationId: null,
      createdAt: NOW - 9 * DAY,
      snapshotAt: NOW - 9 * DAY,
      team: GROWTH,
      createdBy: PRIYA,
    },
    {
      id: "link-private-post",
      kind: "post",
      token: token("private-post"),
      title: "Board deck notes",
      postId: "post-6",
      agentConversationId: null,
      createdAt: NOW - 12 * DAY,
      snapshotAt: NOW - 12 * DAY,
      team: null,
      createdBy: ANA,
    },
  ];

  const RECAPS: ReadonlyArray<WorkspacePublicRecap> = [
    {
      callId: "call-1",
      token: "recap-weekly",
      title: "Weekly product sync",
      sharedAt: DateTime.unsafeMake(NOW - 40 * MINUTE),
      sharedBy: {
        memberId: "member-theo",
        name: "Theo Laurent",
        image: null,
        imageTransformedAt: null,
      },
      circle: { name: "Product", emoji: "🦊" },
    },
    {
      callId: "call-2",
      token: "recap-investor",
      title: "Investor update rehearsal",
      sharedAt: DateTime.unsafeMake(NOW - 4 * DAY),
      sharedBy: { memberId: "member-ana", name: "Ana Kim", image: null, imageTransformedAt: null },
      circle: null,
    },
    {
      callId: "call-3",
      token: "recap-untitled",
      title: null,
      sharedAt: DateTime.unsafeMake(NOW - 6 * DAY),
      sharedBy: null,
      circle: null,
    },
  ];

  const LIST_SIZE = LINKS.length + RECAPS.length;

  const MANY_LINKS = Array.makeBy(
    150,
    (index): PublicLinkRow => ({
      id: `link-many-${index}`,
      kind: "post",
      token: token(`many${index}`),
      title: `Launch notes, week ${150 - index}`,
      postId: `post-many-${index}`,
      agentConversationId: null,
      createdAt: NOW - index * 5 * HOUR,
      snapshotAt: NOW - index * 5 * HOUR,
      team: index % 3 === 0 ? null : PRODUCT,
      createdBy: index % 2 === 0 ? ANA : PRIYA,
    }),
  );

  const MANY_RECAPS = Array.makeBy(
    130,
    (index): WorkspacePublicRecap => ({
      callId: `call-many-${index}`,
      token: `recap-many-${index}`,
      title: `Weekly product sync ${130 - index}`,
      sharedAt: DateTime.unsafeMake(NOW - index * DAY),
      sharedBy: { memberId: "member-ana", name: "Ana Kim", image: null, imageTransformedAt: null },
      circle: index % 4 === 0 ? null : { name: "Product", emoji: "🦊" },
    }),
  );

  const turnOff = async (canvasElement: HTMLElement) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("switch", { name: m.public_links_admin_switch_label() }),
    );
  };

  const showRecaps = async (canvasElement: HTMLElement) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.public_links_settings_tab_recaps() }),
    );
  };

  const expectDialogBody = async (canvasElement: HTMLElement, body: string) => {
    const screen = within(canvasElement.ownerDocument.body);

    await expect(await screen.findByText(body)).toBeVisible();
  };
</script>

<Story name="Loading">
  <WorkspacePublicLinksPlayground workspace="loading" links="loading" />
</Story>

<Story name="Loading links">
  <WorkspacePublicLinksPlayground links="loading" />
</Story>

<Story name="Error">
  <WorkspacePublicLinksPlayground links="error" />
</Story>

<Story name="On, empty">
  <WorkspacePublicLinksPlayground />
</Story>

<Story
  name="On, populated"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole("list", { name: m.public_links_admin_list_heading() });

    await expect(within(list).getAllByRole("listitem")).toHaveLength(LINKS.length);
    await expect(canvas.getByText(String(LIST_SIZE))).toBeVisible();
  }}
>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} />
</Story>

<Story name="On, populated, light" parameters={{ darkMode: { current: "light" } }}>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} />
</Story>

<Story name="Many links">
  <WorkspacePublicLinksPlayground links={MANY_LINKS} recaps={MANY_RECAPS} />
</Story>

<Story
  name="Switching to call recaps"
  play={async ({ canvasElement }) => {
    await showRecaps(canvasElement);

    const canvas = within(canvasElement);
    const list = await canvas.findByRole("list", {
      name: m.public_links_settings_tab_recaps(),
    });

    await expect(within(list).getAllByRole("listitem")).toHaveLength(RECAPS.length);
  }}
>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} />
</Story>

<Story name="Call recaps">
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} tab="recaps" />
</Story>

<Story name="Call recaps, loading">
  <WorkspacePublicLinksPlayground links={LINKS} recaps="loading" tab="recaps" />
</Story>

<Story name="Call recaps, error">
  <WorkspacePublicLinksPlayground links={LINKS} recaps="error" tab="recaps" />
</Story>

<Story name="Call recaps, empty">
  <WorkspacePublicLinksPlayground links={LINKS} tab="recaps" />
</Story>

<Story name="Many call recaps">
  <WorkspacePublicLinksPlayground links={MANY_LINKS} recaps={MANY_RECAPS} tab="recaps" />
</Story>

<Story name="Off">
  <WorkspacePublicLinksPlayground workspace="off" />
</Story>

<Story
  name="Turning off, with links"
  play={async ({ canvasElement }) => {
    await turnOff(canvasElement);
    await expectDialogBody(canvasElement, m.public_links_admin_disable_body({ count: LIST_SIZE }));
  }}
>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} />
</Story>

<Story
  name="Turning off, nothing shared"
  play={async ({ canvasElement }) => {
    await turnOff(canvasElement);
    await expectDialogBody(canvasElement, m.public_links_admin_disable_body_none());
  }}
>
  <WorkspacePublicLinksPlayground />
</Story>

<Story
  name="Turning off, count unknown"
  play={async ({ canvasElement }) => {
    await turnOff(canvasElement);
    await expectDialogBody(canvasElement, m.public_links_admin_disable_body_all());
  }}
>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} counts="loading" />
</Story>

<Story name="Phone" globals={phoneViewport}>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} />
</Story>

<Story name="Phone, call recaps" globals={phoneViewport}>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} tab="recaps" />
</Story>

<Story name="Phone, many call recaps" globals={phoneViewport}>
  <WorkspacePublicLinksPlayground links={MANY_LINKS} recaps={MANY_RECAPS} tab="recaps" />
</Story>

<Story name="Phone, off" globals={phoneViewport}>
  <WorkspacePublicLinksPlayground workspace="off" />
</Story>

<Story
  name="Phone, turning off"
  globals={phoneViewport}
  play={async ({ canvasElement }) => {
    await turnOff(canvasElement);
    await expectDialogBody(canvasElement, m.public_links_admin_disable_body({ count: LIST_SIZE }));
  }}
>
  <WorkspacePublicLinksPlayground links={LINKS} recaps={RECAPS} />
</Story>
