<script lang="ts">
  import { Avatar, cn } from "@reintersect/ui";
  import type { PageProps } from "./$types";
  import { Tiptap } from "$lib/components/ui";

  const { id }: PageProps = $props();

  let editorFocused = $state(false);
</script>

<div class="flex h-full w-full flex-col">
  <div class="flex w-full items-center gap-2 border-b p-4">
    <Avatar.Root class="size-8">
      <Avatar.Image
        src="https://media.licdn.com/dms/image/v2/D4E03AQHA2Fg0nMekOQ/profile-displayphoto-shrink_800_800/B4EZSIww.iG0Ac-/0/1737461279723?e=1748476800&v=beta&t=quPP19LDHAAGAthAtMuSq_LOhJhLXZrEv65E4HO8FeQ"
        alt="Fabia Becaus"
      />
      <Avatar.Fallback class="">FB</Avatar.Fallback>
    </Avatar.Root>
    <p class="font-semibold">Fabia Beacus</p>
  </div>
  <div class="h-full w-full"></div>
  <div
    class={cn(
      "bg-muted/30 align-center border-muted-foreground/30 m-4 flex items-center justify-center rounded-md border p-3 transition-all",
      {
        "border-muted-foreground/55": editorFocused,
      }
    )}
  >
    <Tiptap
      placeholder="Type a message"
      disableDefaultExtensions
      fuckYourPadding
      placeholderOnlyFirstLine
      onFocusChange={(focus) => (editorFocused = focus)}
    />
  </div>
</div>
