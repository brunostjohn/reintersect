<script lang="ts">
  import { Card, Button } from "@reintersect/ui";
  import type { Snippet } from "svelte";
  import { fade } from "svelte/transition";

  interface Props {
    step?: Snippet<[{ continueFn: () => void }]>;
    topText?: Snippet;
    description?: Snippet;
    continueText?: Snippet;
    onContinue?: () => void;
    onBack?: () => void;
    showBack?: boolean;
    progress?: number;
    showContinue?: boolean;
  }

  const {
    step,
    topText,
    description,
    continueText,
    onContinue = () => {},
    onBack = () => {},
    progress = 50,
    showBack = true,
    showContinue = true,
  }: Props = $props();
</script>

<Card.Root>
  <div class="relative h-2 w-full overflow-hidden rounded-t-md">
    <div
      class="bg-primary absolute left-0 top-0 h-full transition-all"
      style="width: {progress}%;"
    ></div>
  </div>
  <Card.Header class="text-center">
    <Card.Title class="text-xl">
      {#if topText}
        {@render topText()}
      {:else}
        It's good to meet you
      {/if}
    </Card.Title>
    <Card.Description>
      {#if description}
        {@render description()}
      {:else}
        Let's get started
      {/if}
    </Card.Description>
  </Card.Header>
  <Card.Content>
    <div class="grid gap-6">
      <div class="grid gap-6">
        {#key step}
          <div class="grid gap-2">
            {@render step?.({ continueFn: onContinue })}
          </div>
        {/key}
        {#if showContinue}
          <Button type="submit" class="w-full" onclick={onContinue}>
            {#if continueText}
              {@render continueText()}
            {:else}
              Continue
            {/if}
          </Button>
        {/if}
      </div>
    </div>
    {#if showBack}
      <div transition:fade>
        <Button variant="ghost" class="mt-2 w-full" onclick={onBack}>Go back</Button>
      </div>
    {/if}
  </Card.Content>
</Card.Root>
