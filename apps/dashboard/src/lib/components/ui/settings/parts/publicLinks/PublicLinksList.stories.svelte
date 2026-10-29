<script module lang="ts">
  import type { PublicLinkKind } from "@reintersect/effect/publicLinks";
  import type { PublicLinkRow, PublicRecapRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, userEvent, within } from "storybook/test";
  import PersonalPublicLinks from "./PersonalPublicLinks.svelte";
  import PublicLinksListPlayground from "./PublicLinksListPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Public links",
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
  const BEARER = {
    id: "member-story",
    user: { name: "Ana Kim", image: null, imageTransformedAt: null },
  };

  const token = (seed: string) => seed.padEnd(43, "x");

  const PASSPORT_LINK: PublicLinkRow = {
    id: "link-passport",
    kind: "passport",
    token: token("passport"),
    title: BEARER.user.name,
    postId: null,
    agentConversationId: null,
    passportMemberId: BEARER.id,
    createdAt: NOW - 4 * DAY,
    snapshotAt: NOW - 30 * MINUTE,
    team: null,
    createdBy: BEARER,
  };

  const STORY_LINKS: ReadonlyArray<PublicLinkRow> = [
    {
      id: "link-story",
      kind: "story",
      token: token("story"),
      title: "Mobile app launch",
      postId: null,
      agentConversationId: null,
      storyId: "story-1",
      createdAt: NOW - 3 * DAY,
      snapshotAt: NOW - 20 * MINUTE,
      team: PRODUCT,
      createdBy: ANA,
    },
    {
      id: "link-story-untitled",
      kind: "story",
      token: token("untitled-story"),
      title: "",
      postId: null,
      agentConversationId: null,
      storyId: "story-2",
      createdAt: NOW - 8 * HOUR,
      snapshotAt: NOW - 8 * HOUR,
      team: null,
      createdBy: ANA,
    },
  ];

  const LINKS: ReadonlyArray<PublicLinkRow> = [
    PASSPORT_LINK,
    ...STORY_LINKS,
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
      id: "link-decision",
      kind: "decision",
      token: token("decision"),
      title: "Move onboarding emails to the new sender",
      postId: "post-2",
      agentConversationId: null,
      createdAt: NOW - 5 * HOUR,
      snapshotAt: NOW - 5 * HOUR,
      team: GROWTH,
      createdBy: THEO,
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
      createdBy: ANA,
    },
    {
      id: "link-message",
      kind: "chatMessage",
      token: token("message"),
      title: "Shipping Thursday works. I'll have the pricing copy in by Wednesday.",
      postId: null,
      agentConversationId: null,
      messageId: "message-1",
      createdAt: NOW - 3 * HOUR,
      snapshotAt: NOW - 3 * HOUR,
      team: PRODUCT,
      createdBy: ANA,
    },
    {
      id: "link-message-untitled",
      kind: "chatMessage",
      token: token("untitled"),
      title: "",
      postId: null,
      agentConversationId: null,
      messageId: "message-2",
      createdAt: NOW - 6 * HOUR,
      snapshotAt: NOW - 6 * HOUR,
      team: GROWTH,
      createdBy: THEO,
    },
    {
      id: "link-conversation",
      kind: "chatConversation",
      shape: "whole",
      token: token("conversation"),
      title: "Pricing page copy",
      postId: "post-4",
      agentConversationId: null,
      createdAt: NOW - 1 * DAY,
      snapshotAt: NOW - 90 * MINUTE,
      team: PRODUCT,
      createdBy: ANA,
    },
    {
      id: "link-outcome",
      kind: "chatConversation",
      shape: "outcome",
      token: token("outcome"),
      title: "Trial length for design partners",
      postId: "post-5",
      agentConversationId: null,
      createdAt: NOW - 7 * HOUR,
      snapshotAt: NOW - 7 * HOUR,
      team: GROWTH,
      createdBy: THEO,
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
      createdBy: THEO,
    },
  ];

  const RECAPS: ReadonlyArray<PublicRecapRow> = [
    {
      id: "call-1",
      postId: "post-4",
      title: "Weekly product sync",
      recapShareToken: "recap-weekly",
      recapSharedAt: NOW - 40 * MINUTE,
      createdAt: NOW - 2 * HOUR,
      team: PRODUCT,
    },
    {
      id: "call-2",
      postId: "post-5",
      title: null,
      recapShareToken: "recap-untitled",
      recapSharedAt: NOW - 6 * DAY,
      createdAt: NOW - 6 * DAY,
      team: PRODUCT,
    },
  ];

  const MANY_KINDS: ReadonlyArray<PublicLinkKind> = ["post", "decision", "agentChat"];
  const MANY_TITLES = [
    "Pricing for the beta cohort",
    "Move onboarding emails to the new sender",
    "Draft a migration plan for the billing tables",
    "Hire a second support engineer before the launch",
    "Retro notes from the March release",
  ];
  const MANY_TEAMS = [PRODUCT, GROWTH];

  const MANY_LINKS = Array.makeBy(120, (index): PublicLinkRow => {
    const kind = MANY_KINDS[index % MANY_KINDS.length];
    const chat = kind === "agentChat";

    return {
      id: `link-many-${index}`,
      kind,
      token: token(`many${index}`),
      title: `${MANY_TITLES[index % MANY_TITLES.length]} (${index + 1})`,
      postId: chat ? null : `post-many-${index}`,
      agentConversationId: chat ? `conversation-many-${index}` : null,
      createdAt: NOW - index * 3 * HOUR,
      snapshotAt: NOW - index * 3 * HOUR,
      team: chat ? null : MANY_TEAMS[index % MANY_TEAMS.length],
      createdBy: ANA,
    };
  });

  const MANY_RECAPS = Array.makeBy(
    80,
    (index): PublicRecapRow => ({
      id: `call-many-${index}`,
      postId: `post-recap-${index}`,
      title: `Weekly sync ${80 - index}`,
      recapShareToken: `recap-many-${index}`,
      recapSharedAt: NOW - index * DAY,
      createdAt: NOW - index * DAY,
      team: PRODUCT,
    }),
  );

  const openPassportMenu = async () => {
    const body = within(document.body);

    await userEvent.click(
      await body.findByRole("button", {
        name: m.common_a11y_actions_for({ name: PASSPORT_LINK.title }),
      }),
    );
    await expect(
      await body.findByRole("menuitem", { name: m.public_links_row_open_source() }),
    ).toBeVisible();
  };

  const openStoryMenu = async () => {
    const body = within(document.body);

    await userEvent.click(
      await body.findByRole("button", {
        name: m.common_a11y_actions_for({ name: STORY_LINKS[0].title }),
      }),
    );
    await expect(
      await body.findByRole("menuitem", { name: m.public_links_row_open_source() }),
    ).toBeVisible();
  };

  const showRecaps = async (canvasElement: HTMLElement) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.public_links_settings_tab_recaps() }),
    );
  };
</script>

<Story name="Loading">
  <PublicLinksListPlayground>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Error">
  <PublicLinksListPlayground links="error" recaps={[]}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Empty">
  <PublicLinksListPlayground links={[]} recaps={[]}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story
  name="Populated"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole("list", { name: m.public_links_settings_title() });

    await expect(within(list).getAllByRole("listitem")).toHaveLength(LINKS.length);
  }}
>
  <PublicLinksListPlayground links={LINKS} recaps={RECAPS}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Passport link" play={openPassportMenu}>
  <PublicLinksListPlayground links={[PASSPORT_LINK]} recaps={[]}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Story links" play={openStoryMenu}>
  <PublicLinksListPlayground links={STORY_LINKS} recaps={[]}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Story links, light" parameters={{ darkMode: { current: "light" } }}>
  <PublicLinksListPlayground links={STORY_LINKS} recaps={[]}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Populated, light" parameters={{ darkMode: { current: "light" } }}>
  <PublicLinksListPlayground links={LINKS} recaps={RECAPS}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Many links">
  <PublicLinksListPlayground links={MANY_LINKS} recaps={MANY_RECAPS}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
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
  <PublicLinksListPlayground links={LINKS} recaps={RECAPS}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Call recaps">
  <PublicLinksListPlayground links={LINKS} recaps={RECAPS}>
    <PersonalPublicLinks tab="recaps" />
  </PublicLinksListPlayground>
</Story>

<Story name="Call recaps, loading">
  <PublicLinksListPlayground links={LINKS}>
    <PersonalPublicLinks tab="recaps" />
  </PublicLinksListPlayground>
</Story>

<Story name="Call recaps, empty">
  <PublicLinksListPlayground links={LINKS} recaps={[]}>
    <PersonalPublicLinks tab="recaps" />
  </PublicLinksListPlayground>
</Story>

<Story name="Many call recaps">
  <PublicLinksListPlayground links={MANY_LINKS} recaps={MANY_RECAPS}>
    <PersonalPublicLinks tab="recaps" />
  </PublicLinksListPlayground>
</Story>

<Story name="Workspace off">
  <PublicLinksListPlayground links={[]} recaps={[]} workspaceEnabled={false}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Phone" globals={phoneViewport}>
  <PublicLinksListPlayground links={LINKS} recaps={RECAPS}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Phone, many links" globals={phoneViewport}>
  <PublicLinksListPlayground links={MANY_LINKS} recaps={MANY_RECAPS}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>

<Story name="Phone, call recaps" globals={phoneViewport}>
  <PublicLinksListPlayground links={LINKS} recaps={RECAPS}>
    <PersonalPublicLinks tab="recaps" />
  </PublicLinksListPlayground>
</Story>

<Story name="Phone, empty" globals={phoneViewport}>
  <PublicLinksListPlayground links={[]} recaps={[]}>
    <PersonalPublicLinks />
  </PublicLinksListPlayground>
</Story>
