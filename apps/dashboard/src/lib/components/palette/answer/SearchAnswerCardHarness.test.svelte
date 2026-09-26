<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import SearchAnswerCard from "./SearchAnswerCard.svelte";

  type Props = ComponentProps<typeof SearchAnswerCard>;

  const props: Props = $props();

  setIsPhoneContext();
</script>

<SearchAnswerCard {...props} />
