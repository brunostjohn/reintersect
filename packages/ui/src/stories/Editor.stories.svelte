<script module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Tiptap } from "$lib/components/tiptap";
  import { TooltipProvider } from "$lib/components/ui/tooltip";

  const { Story } = defineMeta({
    title: "Editor/Tiptap",
    component: Tiptap,
    tags: ["autodocs"],
  });
</script>

<Story name="Default" asChild>
  <TooltipProvider>
    <Tiptap type="messages" />
  </TooltipProvider>
</Story>
