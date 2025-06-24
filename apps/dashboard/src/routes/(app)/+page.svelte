<script lang="ts">
  import { FakeAssPostBox } from "$lib/components/home";
  import { useSession } from "$lib/hooks";
  import HelloAlphaTester from "$lib/components/HelloAlphaTester.svelte";

  const session = useSession();
</script>

{#if session?.user?.firstName}
  <div class="flex flex-col gap-10 p-16">
    <h1 class="text-6xl font-bold">Welcome back, {session.user?.firstName}.</h1>
    <FakeAssPostBox />
    <HelloAlphaTester />
    <!-- <div class="flex flex-col gap-8">
    <Filters />
    <PostPreviewList text="Today">
      <PostPreview
        author={{
          firstName: "Evan",
          image:
            "https://media.licdn.com/dms/image/v2/D4E03AQH6TDfPKRCujQ/profile-displayphoto-shrink_800_800/B4EZSYMrBeGgAg-/0/1737720247099?e=1748476800&v=beta&t=oHWeEstJOCWFxi8IMyCTzrzs9KoEJrDpHmC_Y-aw54M",
        }}
        title="Bad news, everything is falling apart."
        content="Describes today’s database incident. Discussion revolving around finding the cause. Meeting in progress."
        tags={[
          { name: "Urgent", colors: ["text-red-50", "bg-red-900", "bg-red-500"] },
          { name: "Review Requested", colors: ["text-green-50", "bg-green-900", "bg-green-500"] },
        ]}
        circle={{
          name: "Database Stability Push",
          emoji: "📈",
        }}
        comments={1}
      />

      <PostPreview
        author={{
          firstName: "Fabia",
          image:
            "https://media.licdn.com/dms/image/v2/D4E03AQHA2Fg0nMekOQ/profile-displayphoto-shrink_800_800/B4EZSIww.iG0Ac-/0/1737461279723?e=1748476800&v=beta&t=quPP19LDHAAGAthAtMuSq_LOhJhLXZrEv65E4HO8FeQ",
        }}
        title="Good news, I just fixed it."
        content="References yesterday’s changes to database EC2 settings. Discussion around cloud cost saving procedures."
        tags={[{ name: "Follow Up", colors: ["text-orange-50", "bg-orange-900", "bg-orange-500"] }]}
        circle={{
          name: "Database Stability Push",
          emoji: "📈",
        }}
        comments={2}
      />
    </PostPreviewList>
    <PostPreviewList text="Yesterday">
      <PostPreview
        seen
        author={{
          firstName: "Jack",
          image:
            "https://media.licdn.com/dms/image/v2/D4D03AQHto-PJvpY8vw/profile-displayphoto-shrink_800_800/B4DZSZfr2YH0Ac-/0/1737742008311?e=1748476800&v=beta&t=90YFtIRJYrf8X2jahSDhbGgVTK9wsDCK4w_QW5kDVZk",
        }}
        title="You just got your 100th customer! 🎉"
        content="Celebrates the 100th customer of the company. Discussion around the new customer and how to onboard them."
        tags={[
          { name: "Celebration", colors: ["text-purple-50", "bg-purple-900", "bg-purple-500"] },
        ]}
        circle={{
          name: "Customer Success",
          emoji: "🤝🏻",
        }}
        comments={1}
      />
    </PostPreviewList>
  </div> -->
  </div>
{/if}
