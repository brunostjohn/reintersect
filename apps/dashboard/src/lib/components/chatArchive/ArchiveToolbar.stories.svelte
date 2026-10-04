<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Breadcrumb } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import ArchiveToolbar from "./ArchiveToolbar.svelte";
  import { STORY_CHANNELS, STORY_CIRCLE_SLUG } from "./archiveStoryFixtures";

  interface StoryArgs {
    channels: typeof STORY_CHANNELS;
    selectedChannelIds: string[];
    width: string;
  }

  const WINDOW_END = new Date(2026, 8, 18).getTime();
  const WINDOW_START = WINDOW_END - 90 * 86_400_000;

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Toolbar",
    component: ArchiveToolbar,
    render: template,
    args: { channels: STORY_CHANNELS, selectedChannelIds: [], width: "w-[48rem]" },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider>
    <div class={`${args.width} max-w-full border-b border-border/70 px-4 py-2.5`}>
      <ArchiveToolbar
        circleSlug={STORY_CIRCLE_SLUG}
        provider="slack"
        channels={args.channels}
        selectedChannelIds={args.selectedChannelIds}
        sourceChannelIds={undefined}
        windowStart={WINDOW_START}
        windowEnd={WINDOW_END}
      >
        <Breadcrumb.Root class="overflow-hidden">
          <Breadcrumb.List class="flex-nowrap overflow-hidden text-[13px]">
            <Breadcrumb.Item class="min-w-0">
              <!-- i18n-ignore: story fixture circle name -->
              <Breadcrumb.Link href="/circles/engineering" class="truncate">
                🛠️ Engineering and platform reliability
              </Breadcrumb.Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator class="shrink-0" />
            <Breadcrumb.Item class="shrink-0">
              <Breadcrumb.Page>{m.chat_archive_page_breadcrumb()}</Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.List>
        </Breadcrumb.Root>
      </ArchiveToolbar>
    </div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Several channels" />

<Story name="One channel selected" args={{ selectedChannelIds: ["C02INC"] }} />

<Story name="Single channel" args={{ channels: STORY_CHANNELS.slice(0, 1) }} />

<Story name="Phone several channels" args={{ width: "w-[343px]" }} />

<Story
  name="Phone single channel"
  args={{ width: "w-[343px]", channels: STORY_CHANNELS.slice(0, 1) }}
/>
