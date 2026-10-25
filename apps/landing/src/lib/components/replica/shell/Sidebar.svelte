<script module lang="ts">
  import type { LucideIconId } from "$lib/components/Icon.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";

  const PRIMARY_ROWS: readonly { label: string; icon: LucideIconId }[] = [
    { label: CHROME.home, icon: "house" },
    { label: CHROME.activity, icon: "bell" },
    { label: CHROME.settings, icon: "settings" },
  ];

  const ROW_CLASS =
    "peer/menu-button flex h-7 w-full items-center gap-2 overflow-hidden rounded-md p-2 py-1 text-left text-sm [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0";

  const MENU_CLASS = "flex w-full min-w-0 flex-col gap-px text-sm";

  const SECTION_CLASS = "relative flex w-full min-w-0 flex-col px-2 py-1.5";

  const SECTION_LABEL_CLASS =
    "flex h-7 w-full min-w-0 shrink-0 items-center justify-start gap-2 rounded-md px-2 text-xs font-semibold uppercase text-sidebar-foreground/70";

  const SECTION_ACTION_CLASS =
    "flex size-7 shrink-0 items-center justify-center rounded-md p-0 text-muted-foreground";

  const PEER_GLYPH_CLASS = "size-3 shrink-0 text-muted-foreground";

  const PERSON_NAME_CLASS =
    "min-w-0 flex-1 overflow-hidden whitespace-nowrap [mask-image:linear-gradient(to_right,black_calc(100%_-_16px),transparent)]";
</script>

<script lang="ts">
  import type { ShellDisplay } from "$lib/components/replica/types";
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import Icon from "$lib/components/Icon.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import DiscordGlyph from "$lib/components/replica/base/DiscordGlyph.svelte";
  import PeerLogo from "$lib/components/replica/base/PeerLogo.svelte";
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import {
    AGENT_CHATS,
    CIRCLES,
    EXTERNAL_CIRCLES,
    PEOPLE,
    PRESENCE,
    WORKSPACE,
  } from "$lib/story/fixtures";
  import SidebarCircle from "./SidebarCircle.svelte";
  import { SIDEBAR_WIDTH_PX, viewerOf, waitingOnYouCount } from "./shell";

  interface Props {
    shell: ShellDisplay;
  }

  const { shell }: Props = $props();

  const viewer = $derived(PEOPLE[viewerOf(shell)]);
  const others = $derived(Object.values(PEOPLE).filter((person) => person.id !== viewer.id));
  const waiting = $derived(waitingOnYouCount(shell));
</script>

{#snippet sectionHeader(label: string, action: boolean)}
  <div class="flex items-center rounded-md">
    <div class="min-w-0 flex-1">
      <div class={SECTION_LABEL_CLASS}>
        <span class="truncate">{label}</span>
        <Icon id="chevron-down" size={16} class="shrink-0 text-muted-foreground" />
      </div>
    </div>
    {#if action}
      <div class="flex shrink-0 items-center">
        <span class={SECTION_ACTION_CLASS}><Icon id="plus" size={16} /></span>
      </div>
    {/if}
  </div>
{/snippet}

<aside
  class="flex h-full shrink-0 flex-col bg-background text-sidebar-foreground"
  style:width="{SIDEBAR_WIDTH_PX}px"
  data-replica-sidebar=""
>
  <div class="flex flex-col gap-2 p-2">
    <div class="flex min-w-0 items-center gap-1.5">
      <div class="min-w-0 flex-1">
        <span
          class="inline-flex h-10 w-full min-w-0 flex-row items-center justify-start gap-1.5 whitespace-nowrap rounded-md p-2 text-sm font-medium"
        >
          <span class="relative shrink-0">
            <span
              class="relative flex size-6 shrink-0 overflow-hidden rounded-[20%] ring-1 ring-black/10 dark:ring-white/15"
            >
              <enhanced:img
                src={WORKSPACE.logo}
                sizes="48px"
                alt=""
                draggable="false"
                class="aspect-square size-full object-cover"
              />
            </span>
          </span>
          <p class="truncate font-medium">{WORKSPACE.name}</p>
          <Icon id="chevron-down" size={16} class="shrink-0 text-muted-foreground" />
        </span>
      </div>

      <span
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-full p-0 text-foreground/90"
      >
        <Icon id="search" size={18} strokeWidth={1.75} />
      </span>
    </div>
  </div>

  <div class="relative flex min-h-0 flex-1 flex-col">
    <div
      class="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden [mask-image:linear-gradient(to_top,transparent,black_28px)]"
    >
      <div class="flex flex-col gap-2">
        <div class="relative flex w-full min-w-0 flex-col p-2">
          <ul class={MENU_CLASS}>
            {#each PRIMARY_ROWS as row (row.label)}
              <li class="group/menu-item relative">
                <span class={ROW_CLASS}>
                  <Icon id={row.icon} size={16} />
                  <span>{row.label}</span>
                </span>
              </li>
            {/each}
          </ul>
        </div>

        <div class={SECTION_CLASS} data-sidebar-section="circles">
          {@render sectionHeader(CHROME.circles, true)}
          <ul class={MENU_CLASS}>
            {#each CIRCLES as circle (circle.id)}
              <SidebarCircle
                {circle}
                active={circle.id === shell.circle}
                lens={shell.lens}
                unread={shell.unread?.[circle.id] ?? 0}
                waitingOnYou={circle.id === shell.circle ? waiting : 0}
              />
            {/each}
          </ul>
        </div>

        <div class={SECTION_CLASS} data-sidebar-section="external">
          {@render sectionHeader(CHROME.external, true)}
          <ul class={MENU_CLASS}>
            {#each EXTERNAL_CIRCLES as circle (circle.id)}
              <li class="group/menu-item relative">
                <span class={ROW_CLASS}>
                  <PeerLogo logo={circle.logo} />
                  <span
                    class="flex min-w-0 items-baseline gap-1.5 overflow-hidden whitespace-nowrap"
                  >
                    <span class="min-w-0 overflow-hidden whitespace-nowrap">{circle.peer}</span>
                    {#if circle.name !== circle.peer}
                      <span
                        class="min-w-0 shrink-[999] overflow-hidden whitespace-nowrap text-xs text-muted-foreground"
                        >{circle.name}</span
                      >
                    {/if}
                  </span>
                  <span class="flex shrink-0 items-center gap-1.5">
                    {#if circle.source === "slack"}
                      <SlackGlyph class={PEER_GLYPH_CLASS} />
                    {:else if circle.source === "discord"}
                      <DiscordGlyph class={PEER_GLYPH_CLASS} />
                    {:else}
                      <ReintersectMark class={PEER_GLYPH_CLASS} />
                    {/if}
                  </span>
                </span>
              </li>
            {/each}
          </ul>
        </div>

        <div class={SECTION_CLASS} data-sidebar-section="agents">
          {@render sectionHeader(CHROME.agents, false)}
          <ul class={MENU_CLASS}>
            <li class="group/menu-item relative">
              <span class={[ROW_CLASS, "text-muted-foreground"]}>
                <Icon id="plus" size={16} />
                <span>{CHROME.newAgent}</span>
              </span>
            </li>
            {#each AGENT_CHATS as chat (chat.id)}
              <li class="group/menu-item relative">
                <span class={ROW_CLASS}>
                  <span class="flex size-4 shrink-0 items-center justify-center">
                    <BlobatarAvatar id={chat.id} class="size-5" />
                  </span>
                  <p class={PERSON_NAME_CLASS}>{chat.title}</p>
                </span>
              </li>
            {/each}
          </ul>
        </div>

        <div class={SECTION_CLASS} data-sidebar-section="people">
          {@render sectionHeader(CHROME.people, true)}
          <ul class={MENU_CLASS}>
            {#each others as person (person.id)}
              <li class="group/menu-item relative">
                <span class={ROW_CLASS}>
                  <Avatar {person} size={16} presence={PRESENCE[person.id]} />
                  <p class={PERSON_NAME_CLASS}>{person.name}</p>
                </span>
              </li>
            {/each}
          </ul>
        </div>
      </div>
    </div>
  </div>

  <div class="flex flex-col items-center justify-between gap-2 p-2">
    <span
      class="inline-flex w-full flex-row items-center justify-start gap-2 whitespace-nowrap rounded-md p-2 text-sm font-medium"
    >
      <Avatar person={viewer} size={32} presence={PRESENCE[viewer.id]} />
      <span class="flex min-w-0 flex-col items-start justify-start">
        <span class="max-w-full truncate text-sm font-medium">{viewer.name}</span>
        <span class="max-w-full truncate text-xs font-normal text-muted-foreground">
          {viewer.role}
        </span>
      </span>
    </span>
  </div>
</aside>
