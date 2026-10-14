<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { Command, setIsPhoneContext } from "@reintersect/ui";
  import SearchAnswerCard from "./SearchAnswerCard.svelte";

  type Props = ComponentProps<typeof SearchAnswerCard>;

  const props: Props = $props();

  setIsPhoneContext();
</script>

<Command.Root shouldFilter={false}>
  <SearchAnswerCard {...props} />
</Command.Root>
