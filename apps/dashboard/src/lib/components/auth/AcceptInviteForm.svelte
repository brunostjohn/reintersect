<script lang="ts">
  import { cn, Card } from "@reintersect/ui";
  import type { HTMLAttributes } from "svelte/elements";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
  }

  const { class: className, ...props }: Props = $props();
</script>

<div class={cn("flex flex-col gap-6", className)} {...props}>
  <Card.Root>
    <Card.Header class="text-center">
      <Card.Title class="text-xl">It's good to meet you.</Card.Title>
      <Card.Description>To get started, create an account.</Card.Description>
    </Card.Header>
    <Card.Content></Card.Content>
  </Card.Root>
  <div
    class="text-muted-foreground [&_a]:hover:text-primary text-balance text-center text-xs [&_a]:underline [&_a]:underline-offset-4"
  >
    By clicking continue, you agree to our <a href="/legal/terms">Terms of Service</a>{" "}
    and <a href="/legal/privacy">Privacy Policy</a>.
  </div>
</div>
