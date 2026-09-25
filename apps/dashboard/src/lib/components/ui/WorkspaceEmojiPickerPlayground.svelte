<script module lang="ts">
  import { CustomEmojiStore } from "$lib/customEmoji";

  class StoryCustomEmojiStore extends CustomEmojiStore {
    override readonly imageResolver = (image?: string | null) => image ?? undefined;
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MyCirclesResult } from "$lib/customEmoji";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_CUSTOM_EMOJI } from "$lib/customEmoji";

  type StoryEmojiState = "loading" | "error" | "empty" | "populated";

  interface Props {
    children: Snippet;
    state?: StoryEmojiState;
    logo?: string | null;
  }

  const STORY_SESSION = {
    memberId: "member-viewer",
    orgId: "organization-story",
    userId: "user-viewer",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  const STORY_CIRCLES = [
    {
      teamId: "team-story-design",
      role: "admin",
      team: { id: "team-story-design", name: "Design systems", slug: "design-systems", emoji: "🎛️" },
    },
    {
      teamId: "team-story-launch",
      role: "member",
      team: { id: "team-story-launch", name: "Launch", slug: "launch", emoji: "🚀" },
    },
  ] as unknown as MyCirclesResult;

  const STORY_ROWS = STORY_CUSTOM_EMOJI.map((record) => ({
    id: record.id,
    organizationId: STORY_SESSION.orgId,
    teamId: record.teamId,
    addedByMemberId: record.addedByMemberId,
    name: record.name,
    activeName: record.deletedAt === null ? record.name : null,
    image: record.src,
    imageTransformedAt: null,
    imageAnimated: record.animated,
    colourMap: record.colourMap,
    meaning: record.meaning,
    caption: record.caption,
    captionedAt: record.caption === null ? null : record.createdAt,
    deletedAt: record.deletedAt,
    createdAt: record.createdAt,
    updatedAt: record.createdAt,
  }));

  const { children, state = "populated", logo = null }: Props = $props();

  const organization = $derived({
    id: STORY_SESSION.orgId,
    name: "Reintersect",
    logo,
    imageTransformedAt: null,
  });

  const emojiView = () => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };
    if (state === "empty") return { current: [], details: COMPLETE };

    return { current: STORY_ROWS, details: COMPLETE };
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "customEmoji.workspace") return emojiView();
    if (queryName === "orgs.current") return { current: organization, details: COMPLETE };
    if (queryName === "people.meMember") return { current: { role: "admin" }, details: COMPLETE };

    return { current: undefined, details: COMPLETE };
  };

  setStoryZero(viewFor);
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setCustomEmojiAdapter(new StoryCustomEmojiStore(() => ({ circles: STORY_CIRCLES })));
</script>

<main class="bg-background text-foreground flex min-h-screen items-start justify-center p-10">
  {@render children()}
</main>
