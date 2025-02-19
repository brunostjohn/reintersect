<script lang="ts">
  import { Book, ChevronRight } from "@reintersect/ui/icons";
  import { Separator, Skeleton } from "@reintersect/ui";
  import { eden, reactiveQueryArgs } from "$lib";
  import type { PageProps } from "./$types";

  const { data }: PageProps = $props();

  const teamQuery = eden.team(reactiveQueryArgs(() => ({ slug: data.slug }))).get.createQuery();
</script>

{#if $teamQuery.data}
  {@const { emoji, name } = $teamQuery.data}
  <div class="relative mt-16 h-full w-full px-8">
    <p class="mb-2 text-7xl">{emoji}</p>
    <p class="text-4xl font-bold">{name}</p>
    <div class="flex w-full gap-4">
      <div class="w-[70%]"></div>
      <Separator orientation="vertical" class="bg-muted-foreground/30" />
      <div class="w-[30%]">
        <p class="text-muted-foreground mb-3 text-xs font-semibold uppercase">Pinned</p>
        <ul class="mb-8 flex w-full flex-col gap-2">
          <li class="align-center flex flex-row items-center gap-2">
            <img
              src="https://upload.wikimedia.org/wikipedia/commons/thumb/d/d5/Slack_icon_2019.svg/1024px-Slack_icon_2019.svg.png"
              alt="Slack logo"
              class="h-4 w-4"
            />
            <p class="text-sm">Slack Channel</p>
            <ChevronRight class="text-muted-foreground ml-auto h-4 w-4" />
          </li>
          <li class="align-center flex flex-row items-center gap-2">
            <Book class="h-4 w-4 text-pink-300" />
            <p class="text-sm">Team Wiki</p>
            <ChevronRight class="text-muted-foreground ml-auto h-4 w-4" />
          </li>
          <li class="align-center flex flex-row items-center gap-2">
            <img
              src="https://cdn.worldvectorlogo.com/logos/jira-3.svg"
              alt="Jira logo"
              class="h-4 w-4"
            />
            <p class="text-sm">Jira Board</p>
            <ChevronRight class="text-muted-foreground ml-auto h-4 w-4" />
          </li>
        </ul>
        <p class="text-muted-foreground mb-3 text-xs font-semibold uppercase">Members</p>
        <ul class="mb-6 flex w-full flex-col gap-2">
          <li class="align-center flex flex-row items-center gap-2">
            <img
              src="https://media.licdn.com/dms/image/v2/D4E03AQEM7WrKhRVXFg/profile-displayphoto-shrink_800_800/B4EZSxQhIAHMAc-/0/1738140699325?e=1744848000&v=beta&t=KyoGvcC1P8EfAXMLYu7LuOCRiuQDMeOPNy2WLUllZJo"
              alt="Slack logo"
              class="h-4 w-4 rounded-full"
            />
            <p class="text-sm">You</p>
          </li>
        </ul>
      </div>
    </div>
  </div>
{:else}
  <div class="relative mt-16 h-full w-full px-8">
    <Skeleton class="mb-2 h-20 w-20" />
    <Skeleton class="h-10 w-64" />
  </div>
{/if}
