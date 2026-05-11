<script lang="ts">
  import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
  import type { MentionSuggestionItem } from "@/isomorphic";

  const { ...rest }: SuggestionProps<MentionSuggestionItem, MentionSuggestionItem> = $props();

  export const onKeyDown = (props: SuggestionKeyDownProps) => false;
</script>
