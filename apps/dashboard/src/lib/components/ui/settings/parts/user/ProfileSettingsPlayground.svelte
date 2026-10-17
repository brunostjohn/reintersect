<script lang="ts">
  import type { Snippet } from "svelte";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_LINKS,
    STORY_SHORT_BIO,
    storyProfile,
  } from "$lib/components/identity/profileStoryFixtures";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { presenceFixture } from "$lib/story/turnStateFixtures";

  interface Props {
    state: "loading" | "error" | "empty" | "populated";
    children: Snippet;
    memberRole?: "owner" | "admin" | "member";
    emailDomain?: string | null;
    autoJoin?: boolean;
    hiddenJoinOffer?: boolean;
    saveFails?: boolean;
    profile?: "empty" | "filled";
    profileState?: "loaded" | "loading" | "error";
  }

  const {
    state,
    children,
    memberRole = "member",
    emailDomain = null,
    autoJoin = false,
    hiddenJoinOffer = false,
    saveFails = false,
    profile = "empty",
    profileState = "loaded",
  }: Props = $props();

  const OWN_DOMAIN = "northwind.studio";

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["authContext"], {
    user: { email: `alexandria@${OWN_DOMAIN}` },
    dismissedDomainJoinOffer: untrack(() => hiddenJoinOffer)
      ? {
          organizationId: "organization-acme",
          name: "Acme Robotics",
          logo: null,
          imageTransformedAt: null,
          memberCount: 42,
        }
      : null,
  });
  queryClient.setQueryData(["workspaceDomainPreview", OWN_DOMAIN], {
    domain: OWN_DOMAIN,
    claimable: true,
    reason: null,
  });

  const member = $derived({
    id: STORY_ZERO_SESSION.memberId,
    role: memberRole,
    subtitle: "Product designer",
    timeZone: null,
    dndCallsRing: true,
    ...presenceFixture({
      id: STORY_ZERO_SESSION.memberId,
      customStatusEmoji: profile === "filled" ? "🌴" : null,
      customStatusText: profile === "filled" ? "Back Monday" : null,
    }),
    user: {
      id: STORY_ZERO_SESSION.userId,
      firstName: "Alexandria",
      lastName: "Montgomery",
      name: "Alexandria Montgomery",
      email: `alexandria@${OWN_DOMAIN}`,
      image: null,
      imageTransformedAt: null,
    },
  });
  const workspace = $derived({
    id: STORY_ZERO_SESSION.orgId,
    name: "Northwind Studio",
    logo: null,
    emailDomain,
    letUsersJoinByDomain: autoJoin,
  });

  const memberProfile = $derived(
    profile === "filled"
      ? {
          memberId: STORY_ZERO_SESSION.memberId,
          ...storyProfile({
            banner: "violet",
            bio: STORY_SHORT_BIO,
            links: STORY_LINKS.slice(0, 3),
            contact: true,
          }),
          email: `alexandria@${OWN_DOMAIN}`,
        }
      : undefined,
  );

  const profileView = () => {
    if (profileState === "loading") return { current: undefined, details: UNKNOWN };
    if (profileState === "error") return { current: undefined, details: ERRORED };

    return { current: memberProfile, details: COMPLETE };
  };

  setContext(AUTH_CTX_KEY, {
    memberId: STORY_ZERO_SESSION.memberId,
    orgId: STORY_ZERO_SESSION.orgId,
    userId: STORY_ZERO_SESSION.userId,
  });
  setStoryZero(
    (name) => {
      if (name === "memberProfile.byMember" && state === "populated") return profileView();
      if (state === "loading") return { current: undefined, details: UNKNOWN };
      if (state === "error") return { current: undefined, details: ERRORED };
      if (state === "empty") return { current: undefined, details: COMPLETE };

      return { current: name?.startsWith("orgs.") ? workspace : member, details: COMPLETE };
    },
    () => (saveFails ? Promise.reject(new Error("Saving is unavailable")) : Promise.resolve()),
  );

  onDestroy(() => queryClient.clear());
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main class="min-h-screen bg-background text-foreground">{@render children()}</main>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
