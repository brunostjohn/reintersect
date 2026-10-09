<script lang="ts">
  interface Props {
    title: string;
    body: string;
  }

  const { title, body }: Props = $props();
</script>

<div class="rounded-xl border border-dashed border-muted-foreground/30 px-4 py-8 text-center">
  <p class="text-sm font-medium">{title}</p>
  <p class="mx-auto mt-1 max-w-sm text-pretty text-[13px] text-muted-foreground">{body}</p>
</div>
