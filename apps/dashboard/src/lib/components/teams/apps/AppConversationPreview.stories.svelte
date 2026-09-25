<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppConversationPreviewPlayground from "./AppConversationPreviewPlayground.svelte";
  import { storyConversation, storyStream } from "./appStreamsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Apps/App conversation preview",
    component: AppConversationPreviewPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const github = storyStream({ id: "stream-github", name: "GitHub", toolkit: "github" });
  const vercel = storyStream({ id: "stream-vercel", name: "Vercel", toolkit: "vercel" });
  const alerts = storyStream({ id: "stream-alerts", name: "Pager alerts" });

  const unpromoted = storyConversation({
    id: "post-pr",
    stream: github,
    title: "Add retry budget to the ingest worker (#1712)",
    body: [
      "Opened by fabia: caps retries at five with jitter and records the attempt count.",
      "Checks: 14 passed, 1 pending.",
    ],
    updates: 3,
  });
  const promoted = storyConversation({
    id: "post-deploy",
    stream: github,
    title: "Deploy failed on main",
    body: ["The build step exited with code 1 after the lockfile changed."],
    updates: 1,
    promoted: true,
  });
  const persona = storyConversation({
    id: "post-preview",
    stream: vercel,
    persona: "Preview bot",
    title: "Preview ready for rei-app-posts",
    body: ["The preview for the latest commit is live and passing its smoke check."],
  });
  const glyph = storyConversation({
    id: "post-alert",
    stream: alerts,
    title: "p95 latency above 800 ms on the sync endpoint",
    body: ["Triggered at 15:52 UTC.", "Region: us-east.", "Threshold: 800 ms for 5 minutes."],
    updates: 14,
  });
  const reacted = storyConversation({
    id: "post-reacted",
    stream: github,
    title: "Nightly backup finished",
    body: ["All 42 tables exported to cold storage in 3 minutes."],
    updates: 2,
    reactions: [
      { emoji: "🎉", firstName: "Ada", lastName: "Lovelace" },
      { emoji: "👀", firstName: "Grace", lastName: "Hopper" },
    ],
  });
  const longTitle = storyConversation({
    id: "post-long",
    stream: github,
    title:
      "Refactor the notification digest scheduler so per-stream episodes coalesce across bursty CI events",
    body: [
      "This pull request reworks the digest scheduler.",
      "It moves coalescing into the worker.",
      "It adds a bounded jittered retry.",
      "It removes the legacy cron path.",
      "It updates the docs and the skill.",
    ],
    updates: 200,
  });
</script>

<Story name="Unpromoted" args={{ conversations: [unpromoted] }} />
<Story name="Promoted" args={{ conversations: [promoted] }} />
<Story name="PersonaOverride" args={{ conversations: [persona] }} />
<Story name="GlyphAvatar" args={{ conversations: [glyph] }} />
<Story name="WithReactions" args={{ conversations: [reacted] }} />
<Story name="LongTitle" args={{ conversations: [longTitle] }} />
<Story name="Loading" args={{ conversations: [], skeletons: 3 }} />
<Story
  name="PopulatedListWithoutVirtualizer"
  args={{ conversations: [unpromoted, promoted, persona, glyph, longTitle] }}
/>
<Story
  name="Phone"
  args={{ conversations: [unpromoted, promoted, persona] }}
  globals={PHONE_VIEWPORT}
/>
