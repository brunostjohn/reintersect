<script module lang="ts">
  import type { RsvpInvite } from "$lib/rsvp";
  import type { ViewerCall, ViewerCallMember, ViewerSurface } from "./viewerCallWire";
  import GuestRecapView from "@reintersect/recap-svelte/components/GuestRecapView";
  import { guestRecapFixture } from "@reintersect/recap-svelte/fixtures";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { firstLetter, paletteColor, personInitials } from "$lib/initials";
  import RecapStateScreen from "$lib/RecapStateScreen.svelte";
  import RsvpInvitePlayground from "$lib/RsvpInvitePlayground.svelte";
  import { memberPillDismissalKey, rememberMemberPillDismissed } from "./memberPillDismissal";
  import { viewerCallQueryKey } from "./viewerCallQuery";
  import { NOT_A_MEMBER } from "./viewerCallWire";
  import WorkspaceBanner from "./WorkspaceBanner.svelte";

  const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  const DISMISSED_TOKEN = "Qm2vT8xLc4RnW7pJ0yHa5sKd9fBe3gZu6iOtN1wXqEc";

  const PAGE_URL = new URL(`https://shared.reintersect.com/call/${TOKEN}?segment=12`);

  const MEMBER: ViewerCallMember = {
    member: true,
    url: "https://app.reintersect.com/circles/product/conversation/story-post?call=story-call&view=recap&source=share",
    circle: { name: "Product", emoji: "🚀" },
    workspace: null,
  };

  const INVITE_MEMBER: ViewerCallMember = {
    ...MEMBER,
    url: "https://app.reintersect.com/circles/product/conversation/story-post?call=story-call",
  };

  const OTHER_WORKSPACE: ViewerCallMember = { ...MEMBER, workspace: { name: "Northwind" } };

  const LINK_MEMBER: ViewerCallMember = {
    ...MEMBER,
    url: "https://app.reintersect.com/circles/product/conversation/story-post#decision",
  };

  const CHAT_LINK_MEMBER: ViewerCallMember = {
    ...MEMBER,
    url: "https://app.reintersect.com/agents/story-chat",
    circle: { name: "Pricing page teardown", emoji: "" },
  };

  const LONG_NAMES: ViewerCallMember = {
    ...MEMBER,
    circle: { name: "Customer research and the importer launch working group", emoji: "🧪" },
    workspace: { name: "Northwind Traders International Holdings" },
  };

  interface BannerAnswer {
    readonly surface: ViewerSurface;
    readonly answer?: ViewerCall;
    readonly token?: string;
  }

  const bannerClient = ({ surface, answer, token = TOKEN }: BannerAnswer) => {
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });

    if (answer !== undefined) {
      client.setQueryData(viewerCallQueryKey({ surface, token }), answer);
    }

    return client;
  };

  const CLIENTS = {
    loading: bannerClient({ surface: "recap" }),
    guest: bannerClient({ surface: "recap", answer: NOT_A_MEMBER }),
    member: bannerClient({ surface: "recap", answer: MEMBER }),
    otherWorkspace: bannerClient({ surface: "recap", answer: OTHER_WORKSPACE }),
    invite: bannerClient({ surface: "rsvp", answer: INVITE_MEMBER }),
    inviteOtherWorkspace: bannerClient({
      surface: "rsvp",
      answer: { ...INVITE_MEMBER, workspace: { name: "Northwind" } },
    }),
    emptyEmoji: bannerClient({
      surface: "recap",
      answer: { ...MEMBER, circle: { name: "Product", emoji: "" } },
    }),
    longNames: bannerClient({ surface: "recap", answer: LONG_NAMES }),
    link: bannerClient({ surface: "link", answer: LINK_MEMBER }),
    chatLink: bannerClient({ surface: "link", answer: CHAT_LINK_MEMBER }),
    dismissed: bannerClient({ surface: "recap", answer: MEMBER, token: DISMISSED_TOKEN }),
  };

  rememberMemberPillDismissed(memberPillDismissalKey({ surface: "recap", token: DISMISSED_TOKEN }));

  const RECAP = guestRecapFixture();

  const INVITER = "Ada Lovelace";

  const INVITE: RsvpInvite = {
    title: "Launch review with Lumen",
    workspaceName: "Acme",
    logo: {
      src: null,
      srcset: undefined,
      initial: firstLetter("Acme"),
      color: paletteColor("Acme"),
    },
    inviter: {
      id: "story-inviter",
      name: INVITER,
      initials: personInitials(INVITER),
      src: null,
      srcset: undefined,
    },
    scheduledFor: Date.UTC(2026, 9, 6, 15, 0),
    answer: "going",
    closed: null,
  };

  const JOIN_URL = "https://app.reintersect.com/call/story-join?invite=story-invite";

  const CALENDAR = {
    ics: "https://shared.reintersect.com/rsvp/story-invite/invite.ics",
    google:
      "https://calendar.google.com/calendar/render?action=TEMPLATE&text=Launch%20review%20with%20Lumen",
  };

  const { Story } = defineMeta({
    title: "Share/Member banner",
    component: WorkspaceBanner,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: { state: { page: { url: PAGE_URL } } },
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
          phone320: {
            name: "Phone 320 x 568",
            styles: { width: "320px", height: "568px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const PHONE_320 = { viewport: { value: "phone320", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

{#snippet banner(client: QueryClient, surface: ViewerSurface, token: string = TOKEN)}
  <QueryClientProvider {client}>
    <WorkspaceBanner {surface} {token} />
  </QueryClientProvider>
{/snippet}

{#snippet overRecap()}
  <div class="fixed inset-0 flex flex-col">
    {@render banner(CLIENTS.member, "recap")}
    <GuestRecapView recap={RECAP} />
  </div>
{/snippet}

{#snippet overInvite()}
  {@render banner(CLIENTS.invite, "rsvp")}
  <RsvpInvitePlayground invite={INVITE} joinUrl={JOIN_URL} calendar={CALENDAR} />
{/snippet}

<Story name="Loading renders nothing" asChild>{@render banner(CLIENTS.loading, "recap")}</Story>

<Story name="Guest renders nothing" asChild>{@render banner(CLIENTS.guest, "recap")}</Story>

<Story name="Dismissed renders nothing" asChild>
  {@render banner(CLIENTS.dismissed, "recap", DISMISSED_TOKEN)}
</Story>

<Story name="Member" asChild>{@render banner(CLIENTS.member, "recap")}</Story>

<Story name="Member in another workspace" asChild>
  {@render banner(CLIENTS.otherWorkspace, "recap")}
</Story>

<Story name="Invite member" asChild>{@render banner(CLIENTS.invite, "rsvp")}</Story>

<Story name="Invite member in another workspace" asChild>
  {@render banner(CLIENTS.inviteOtherWorkspace, "rsvp")}
</Story>

<Story name="Public link member" asChild>{@render banner(CLIENTS.link, "link")}</Story>

<Story name="Public chat member" asChild>{@render banner(CLIENTS.chatLink, "link")}</Story>

<Story name="Phone 390, public link member" asChild globals={PHONE_390}>
  {@render banner(CLIENTS.link, "link")}
</Story>

<Story name="Empty emoji" asChild>{@render banner(CLIENTS.emptyEmoji, "recap")}</Story>

<Story name="Long names" asChild>{@render banner(CLIENTS.longNames, "recap")}</Story>

<Story name="Light mode" asChild parameters={LIGHT}>
  {@render banner(CLIENTS.otherWorkspace, "recap")}
</Story>

<Story name="Light mode, over the recap" asChild parameters={LIGHT}> {@render overRecap()} </Story>

<Story name="Phone 390" asChild globals={PHONE_390}>
  {@render banner(CLIENTS.member, "recap")}
</Story>

<Story name="Phone 390, another workspace" asChild globals={PHONE_390}>
  {@render banner(CLIENTS.otherWorkspace, "recap")}
</Story>

<Story name="Phone 390, invite member" asChild globals={PHONE_390}>
  {@render banner(CLIENTS.invite, "rsvp")}
</Story>

<Story name="Phone 320" asChild globals={PHONE_320}>
  {@render banner(CLIENTS.member, "recap")}
</Story>

<Story name="Phone 320, another workspace" asChild globals={PHONE_320}>
  {@render banner(CLIENTS.otherWorkspace, "recap")}
</Story>

<Story name="Phone 320, long names" asChild globals={PHONE_320}>
  {@render banner(CLIENTS.longNames, "recap")}
</Story>

<Story name="Over the recap" asChild>{@render overRecap()}</Story>

<Story name="Phone 390, over the recap" asChild globals={PHONE_390}> {@render overRecap()} </Story>

<Story name="Over a recap still being written" asChild>
  <div class="fixed inset-0 flex flex-col">
    {@render banner(CLIENTS.member, "recap")}
    <RecapStateScreen
      view="notReady"
      status={503}
      processing="summarizing"
      lost={false}
      retryHref={PAGE_URL.pathname}
    />
  </div>
</Story>

<Story name="Over the RSVP page" asChild>{@render overInvite()}</Story>

<Story name="Phone 390, over the RSVP page" asChild globals={PHONE_390}>
  {@render overInvite()}
</Story>

<Story name="Phone 320, over the RSVP page" asChild globals={PHONE_320}>
  {@render overInvite()}
</Story>
