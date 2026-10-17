<script module lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";
  import type { StoryBanner } from "./profileStoryFixtures";
  import { presenceFixture } from "$lib/story/turnStateFixtures";

  const MINUTE_MILLIS = 60_000;
  const HOUR_MILLIS = 60 * MINUTE_MILLIS;

  export type MemberCardScenario =
    | "loading"
    | "online"
    | "idle"
    | "dnd"
    | "offline"
    | "inMeeting"
    | "customStatus"
    | "longText"
    | "self";

  export type MemberCardStoryMode = "card" | "row";

  export type MemberProfileStoryState = "loaded" | "loading" | "hidden" | "failed";

  export const STORY_ADA_ID = "member-ada";
  export const STORY_SELF_ID = "member-story";

  const STORY_PRESENCE = {
    loading: "online",
    online: "online",
    idle: "idle",
    dnd: "dnd",
    offline: "offline",
    inMeeting: "online",
    customStatus: "idle",
    longText: "online",
    self: "online",
  } satisfies Record<MemberCardScenario, MemberPresence>;

  const storyPerson = (scenario: MemberCardScenario) => {
    const self = scenario === "self";
    const long = scenario === "longText";

    return {
      id: self ? STORY_SELF_ID : STORY_ADA_ID,
      organizationId: "organization-story",
      userId: self ? "user-story" : "user-ada",
      role: "member",
      subtitle: long
        ? "Principal product designer for onboarding, billing and the workspace switcher"
        : "Design lead",
      timeZone: self ? null : "Asia/Tokyo",
      deactivated: false,
      ...presenceFixture({
        id: self ? STORY_SELF_ID : STORY_ADA_ID,
        ...(scenario === "inMeeting" ? { inCallSince: Date.now() - 12 * MINUTE_MILLIS } : {}),
        ...(scenario === "customStatus"
          ? {
              customStatusEmoji: "🌴",
              customStatusText: "On holiday in Lisbon, back on the 20th",
              customStatusUntil: Date.now() + 50 * HOUR_MILLIS,
            }
          : {}),
        ...(long
          ? {
              customStatusEmoji: "🎧",
              customStatusText:
                "Heads down on the circle chat launch until the release notes go out, ping me only if it's on fire",
              customStatusUntil: Date.now() + 3 * HOUR_MILLIS,
            }
          : {}),
      }),
      user: {
        id: self ? "user-story" : "user-ada",
        name: long ? "Adaline Augusta King-Noel Lovelace-Byron" : "Ada Lovelace",
        firstName: long ? "Adaline Augusta" : "Ada",
        lastName: long ? "King-Noel Lovelace-Byron" : "Lovelace",
        image: null,
        imageTransformedAt: null,
      },
    };
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { memberPresence } from "@reintersect/zero/helpers";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { actorIdentity } from "$lib/identity/actorIdentity";
  import { setPresenceContext } from "$lib/presence";
  import ActorAvatar from "./ActorAvatar.svelte";
  import MemberCard from "./MemberCard.svelte";
  import MemberHoverCard, { MEMBER_NAME_LINK_CLASS } from "./MemberHoverCard.svelte";
  import { hoverCardMemberId, MEMBER_CARD_SURFACE_CLASS } from "./memberCard";
  import {
    STORY_LINKS,
    STORY_LONG_BIO,
    STORY_SHORT_BIO,
    storyProfile,
  } from "./profileStoryFixtures";

  interface Props {
    scenario?: MemberCardScenario;
    mode?: MemberCardStoryMode;
    theme?: StoryTheme;
    banner?: StoryBanner;
    bio?: "short" | "long";
    links?: number;
    contact?: boolean;
    profileState?: MemberProfileStoryState;
  }

  const {
    scenario = "online",
    mode = "card",
    theme,
    banner,
    bio,
    links = 0,
    contact = false,
    profileState = "loaded",
  }: Props = $props();

  const person = $derived(storyPerson(scenario));
  const cardPerson = $derived({ ...person, ...memberPresence(person) });
  const presence = $derived(STORY_PRESENCE[scenario]);
  const profile = $derived(
    storyProfile({
      banner,
      bio: bio === "long" ? STORY_LONG_BIO : bio && STORY_SHORT_BIO,
      links: STORY_LINKS.slice(0, links),
      contact,
    }),
  );
  const shownProfile = $derived(profileState === "loaded" ? profile : null);
  const authors = $derived([
    actorIdentity(
      { id: person.id, kind: "member", member: { id: person.id, user: person.user } },
      { fallbackId: person.id },
    ),
    actorIdentity({ id: "reintersect", kind: "agent" }, { fallbackId: "reintersect" }),
  ]);

  const profileView = () => {
    if (profileState === "loading") return { current: undefined, details: UNKNOWN };
    if (profileState === "failed") return { current: undefined, details: ERRORED };

    return { current: shownProfile ?? undefined, details: COMPLETE };
  };

  setContext(AUTH_CTX_KEY, {
    memberId: STORY_SELF_ID,
    orgId: "organization-story",
    userId: "user-story",
  });
  setMentionAdapter({
    search: () => Promise.resolve([]),
    memoryFacts: { enabled: true, noun: "agents" },
  });
  setPresenceContext({
    isOnline: () => presence === "online",
    presenceOf: () => presence,
  });
  setStoryZero((queryName) => {
    if (queryName === "memberProfile.byMember") return profileView();

    return {
      current: queryName === "people.person" && scenario !== "loading" ? person : undefined,
      details: scenario === "loading" ? UNKNOWN : COMPLETE,
    };
  });
</script>

<PrimitiveStoryFrame {theme} width="column">
  {#if mode === "card"}
    <div class={MEMBER_CARD_SURFACE_CLASS} data-member-card-story={scenario}>
      <MemberCard
        memberId={person.id}
        person={scenario === "loading" || profileState === "loading" ? undefined : cardPerson}
        profile={shownProfile}
      />
    </div>
  {:else}
    <div class="flex flex-col gap-1 rounded-xl border border-border/70 py-2">
      {#each authors as author (author.id)}
        {@const memberId = hoverCardMemberId(author)}
        <div class="flex gap-3 px-4 py-2" data-member-card-story-row={author.kind}>
          <MemberHoverCard {memberId} decorative class="flex size-8 shrink-0 rounded-full">
            <ActorAvatar identity={author} sizes="32px" class="size-8" presence />
          </MemberHoverCard>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold leading-5">
              <MemberHoverCard {memberId} class={MEMBER_NAME_LINK_CLASS}>
                {author.name}
              </MemberHoverCard>
            </p>
            <p class="text-sm leading-[1.5] text-foreground">
              Shipping the onboarding checklist today, shout if anything looks off.
            </p>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</PrimitiveStoryFrame>
