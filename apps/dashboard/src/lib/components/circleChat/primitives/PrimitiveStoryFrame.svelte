<script module lang="ts">
  export type StoryTheme = "dark" | "light";

  export type StoryWidth = "main" | "column" | "narrow";

  const WIDTH_CLASS: Record<StoryWidth, string> = {
    main: "w-full max-w-[1100px]",
    column: "w-full max-w-3xl",
    narrow: "w-[320px] rounded-md border border-border/70 py-4",
  };
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";

  interface Props {
    children: Snippet;
    theme?: StoryTheme;
    width?: StoryWidth;
    class?: string;
  }

  const { children, theme, width = "column", class: className }: Props = $props();

  setIsPhoneContext();

  $effect(() => {
    if (theme === undefined) return;

    const dark = theme === "dark";
    const targets = [document.documentElement, document.body];
    const previous = targets.map((target) => target.classList.contains("dark"));
    const enforce = () => {
      for (const target of targets) {
        if (target.classList.contains("dark") !== dark) target.classList.toggle("dark", dark);
      }
    };
    const observer = new MutationObserver(enforce);

    enforce();

    for (const target of targets) observer.observe(target, { attributeFilter: ["class"] });

    return () => {
      observer.disconnect();

      for (const [index, target] of targets.entries()) {
        target.classList.toggle("dark", previous[index]);
      }
    };
  });
</script>

<Tooltip.Provider>
  <div
    class={cn(
      "min-h-screen bg-background p-6 text-foreground max-md:px-0",
      theme === "dark" && "dark",
    )}
    data-story-theme={theme}
  >
    <div class={cn("flex flex-col gap-6", WIDTH_CLASS[width], className)}>
      {@render children()}
    </div>
  </div>
</Tooltip.Provider>
