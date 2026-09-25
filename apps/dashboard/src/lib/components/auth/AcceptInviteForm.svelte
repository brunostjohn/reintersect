<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { m } from "@reintersect/copy/messages";
  import { Card, cn } from "@reintersect/ui";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();
</script>

<div class={cn("flex flex-col gap-6", className)} {...props}>
  <Card.Root>
    <Card.Header class="text-center">
      <Card.Title class="text-xl">{m.auth_accept_invite_title()}</Card.Title>
      <Card.Description>{m.auth_accept_invite_description()}</Card.Description>
    </Card.Header>
    <Card.Content></Card.Content>
  </Card.Root>
  <div
    class="text-balance text-center text-xs text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a]:hover:text-primary"
  >
    {m.auth_accept_invite_terms_prefix()}
    <a href="/legal/terms">{m.auth_accept_invite_terms_link()}</a>
    {m.auth_accept_invite_terms_conjunction()}
    <a href="/legal/privacy">{m.auth_accept_invite_privacy_link()}</a>.
  </div>
</div>
