<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Button } from "@reintersect/ui";
  import { getAllContexts } from "svelte";
  import { Toaster, toast } from "svelte-sonner";
  import GlobalNotificationDisplay from "./GlobalNotificationDisplay.svelte";

  interface Props {
    notification: ComponentProps<typeof GlobalNotificationDisplay>["notification"];
  }

  const { notification }: Props = $props();

  const contexts = getAllContexts();
</script>

<Button
  class="mt-44"
  onclick={() =>
    toast.custom(GlobalNotificationDisplay, {
      componentProps: { notification, contexts },
      duration: Infinity,
      classes: {
        toast:
          "w-full group-[.toaster]:border-transparent group-[.toaster]:bg-transparent group-[.toaster]:shadow-none",
      },
      position: "top-center",
      unstyled: true,
    })}
>
  Show toast
</Button>

<Toaster />

<div class="mt-6">
  <GlobalNotificationDisplay {notification} />
</div>
