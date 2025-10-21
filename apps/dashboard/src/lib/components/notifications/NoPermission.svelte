<script lang="ts">
  import { Card, Button } from "@reintersect/ui";
  import { Bell } from "@reintersect/ui/icons";

  interface Props {
    dismiss: () => void;
    enable: () => void;
  }

  const { dismiss, enable }: Props = $props();
</script>

<Card.Root class="flex items-center gap-3 p-4 align-middle">
  <div class="bg-muted flex size-12 min-h-12 min-w-12 items-center justify-center rounded-full">
    <Bell class="size-6 max-h-6 min-h-6 min-w-6 max-w-6" />
  </div>
  <div>
    <p class="text-lg font-semibold">Notifications</p>
    <p class="text-muted-foreground text-sm">
      To know when things happen in your circles, enable notifications for Reintersect.
    </p>
  </div>
  <div class="ml-auto flex items-center gap-2">
    <Button variant="outline" onclick={dismiss}>Dismiss</Button>
    <Button onclick={enable}>Enable</Button>
  </div>
</Card.Root>
