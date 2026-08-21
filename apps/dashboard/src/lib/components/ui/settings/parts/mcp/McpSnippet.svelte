<script lang="ts">
  import { CopyButton } from "@reintersect/ui";

  interface Props {
    code: string;
    label: string;
  }

  const { code, label }: Props = $props();
</script>

<div class="relative rounded-lg border border-muted-foreground/15 bg-muted overflow-hidden">
  <pre class="overflow-x-auto px-4 py-3 pr-12 font-mono text-[13px] leading-relaxed"><code
      >{code}</code
    ></pre>
  <div
    aria-hidden="true"
    class="pointer-events-none absolute bottom-3 right-0 top-0 w-32 bg-gradient-to-l from-muted from-30% to-transparent"
  ></div>
  <CopyButton.CopyButton
    text={code}
    aria-label={label}
    class="absolute right-2 top-2 size-8 text-muted-foreground hover:text-foreground"
  />
</div>
