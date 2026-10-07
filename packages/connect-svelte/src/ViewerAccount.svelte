<script lang="ts">
  import type { ViewerSignedIn } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import ChatPeerGlyph from "./ChatPeerGlyph.svelte";

  interface Props {
    account: ViewerSignedIn;
    class?: string;
  }

  const { account, class: className }: Props = $props();

  const signedInAs = $derived(m.connect_viewer_signed_in_as({ name: account.displayName }));
</script>

<form
  method="POST"
  action={account.signOutAction}
  class={cn("@container/account flex min-w-0 items-center", className)}
  data-testid="connect-viewer-account"
>
  <div
    class="flex w-full min-w-0 items-center justify-end gap-2 whitespace-nowrap text-xs text-muted-foreground"
  >
    <ChatPeerGlyph provider={account.provider} class="size-3.5 shrink-0" />
    <span class="flex min-w-0 items-center gap-1" title={signedInAs}>
      <span class="sr-only">{signedInAs}</span>
      <span class="hidden shrink-0 @[14rem]/account:inline" aria-hidden="true">
        {m.connect_viewer_signed_in_prefix()}
      </span>
      <span class="min-w-0 truncate" aria-hidden="true">{account.displayName}</span>
    </span>
    <span class="size-0.5 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden="true"></span>
    <button
      type="submit"
      class="relative shrink-0 rounded-sm font-medium text-foreground underline-offset-4 after:absolute after:-inset-x-1 after:-inset-y-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="connect-viewer-sign-out"
    >
      {m.connect_viewer_sign_out()}
    </button>
  </div>
</form>
