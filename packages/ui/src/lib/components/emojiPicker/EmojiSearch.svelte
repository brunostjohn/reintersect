<script lang="ts">
  import { Search } from "lucide-svelte";
  import { Input } from "../ui";

  //
</script>

<div class="sticky top-0 z-10 p-2">
  <div class="mx-auto px-1">
    <div
      class="bg-background/50 mx-auto flex items-center rounded-md border px-3 backdrop-blur-xl backdrop-saturate-150"
    >
      <Search class="text-muted-foreground size-4" />
      <Input
        type="text"
        placeholder="Search for an emoji..."
        class="!border-none bg-transparent !shadow-none !outline-none !outline-0 !outline-transparent !ring-0 !ring-transparent focus-within:outline-none focus-within:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
      />
    </div>
  </div>
</div>
