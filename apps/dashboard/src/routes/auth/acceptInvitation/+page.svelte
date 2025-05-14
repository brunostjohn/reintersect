<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { GalleryVerticalEnd } from "@reintersect/ui/icons";
  import type { PageProps } from "./$types";
  import { LoginForm } from "$lib/components/auth";

  const { data }: PageProps = $props();
</script>

<div
  class={cn(
    "flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10",
    globalThis.RE_IN_DESKTOP_ENV ? "" : "bg-muted"
  )}
>
  <div class="flex w-full max-w-sm flex-col gap-6">
    <div class="flex items-center gap-2 self-center font-medium">
      <div
        class="bg-primary text-primary-foreground flex h-6 w-6 items-center justify-center rounded-md"
      >
        <GalleryVerticalEnd class="size-4" />
      </div>
      Reintersect
    </div>
    <LoginForm
      overrideTitle="It's good to meet you."
      overrideDescription="To accept the invitation, create an account."
      inviteId={data.id}
    />
  </div>
</div>
