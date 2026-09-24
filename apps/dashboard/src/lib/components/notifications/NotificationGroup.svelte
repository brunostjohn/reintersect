<script lang="ts">
  interface Props {
    text: string;
  }

  const { text }: Props = $props();
</script>

<div class="flex items-center gap-2 align-middle">
  <p class="w-fit min-w-fit text-sm font-semibold uppercase text-muted-foreground">{text}</p>
  <div aria-hidden="true" class="h-px w-full bg-border"></div>
</div>
