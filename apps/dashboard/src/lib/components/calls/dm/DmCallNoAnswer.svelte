<script lang="ts">
  import type { DmCallPartner } from "./types";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, buttonVariants, cn } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    partner: DmCallPartner;
    chatHref: string;
    calling?: boolean;
    onCallAgain: () => void;
  }

  const { partner, chatHref, calling = false, onCallAgain }: Props = $props();
</script>

<div
  class="flex h-full min-h-0 w-full flex-col items-center justify-center gap-6 bg-background px-4 py-10 text-center"
  role="status"
>
  <AvatarWrapper
    sizes="72px"
    memberId={partner.memberId}
    user={partner.user}
    class="size-[72px] opacity-80"
  />

  <div class="flex max-w-sm flex-col gap-1.5">
    <h1 class="text-lg font-semibold tracking-tight">{m.calls_dm_no_answer()}</h1>
    <p class="text-pretty text-sm text-muted-foreground">
      {m.calls_dm_no_answer_hint({ name: partner.name })}
    </p>
  </div>

  <div class="flex w-full max-w-xs flex-col gap-2 sm:w-auto sm:max-w-none sm:flex-row">
    <Button
      class="h-11 gap-2 rounded-full bg-brand-600 px-5 text-white hover:bg-brand-700"
      disabled={calling}
      onclick={onCallAgain}
    >
      <Phone class="size-4" />
      {m.calls_dm_call_again()}
    </Button>
    <a
      href={chatHref}
      class={cn(buttonVariants({ variant: "outline" }), "h-11 gap-2 rounded-full px-5")}
    >
      <ArrowLeft class="size-4" />
      {m.calls_dm_back_to_chat()}
    </a>
  </div>
</div>
