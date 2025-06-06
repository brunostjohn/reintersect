<script lang="ts">
  import { Button, Separator, Skeleton } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import { EllipsisIcon, Pencil } from "@reintersect/ui/icons";
  import { eden, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { TeamSidebar } from ".";
  import EditModal from "./EditModal.svelte";
  import InviteModal from "./InviteModal.svelte";

  interface Props {
    teamSlug: string;
    children?: Snippet;
    child?: Snippet<[InferOutput["team"][":slug"]["get"]]>;
  }

  const { teamSlug: slug, children, child }: Props = $props();

  const teamQuery = eden.team(reactiveQueryArgs(() => ({ slug }))).get.createQuery();
</script>

{#if $teamQuery.data}
  {@const { emoji, name, memberCount, members } = $teamQuery.data}
  <div class="relative m-4 mx-auto w-full max-w-screen-2xl px-8 pb-4">
    <img src="https://avatar.vercel.sh/abcd" alt="" class="aspect-[44_/_9] w-full rounded-lg" />
    <div class="relative -top-12 mx-6">
      <p class="mb-2 text-7xl">{emoji}</p>
      <div class="flex items-center gap-2">
        <p class="text-4xl font-bold">{name}</p>
        <InviteModal />
        <EditModal />
      </div>
    </div>
    <div class="relative -top-12 mt-6 flex w-full gap-4">
      <div class="w-[70%]">
        {@render children?.()}
        {@render child?.($teamQuery.data)}
      </div>
      <Separator orientation="vertical" class="" />
      <TeamSidebar {memberCount} {members} />
    </div>
  </div>
{:else}
  <div class="relative mt-16 w-full px-8">
    <Skeleton class="mb-2 h-20 w-20" />
    <Skeleton class="h-10 w-64" />
  </div>
{/if}
