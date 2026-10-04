<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { formatLanguageLabel, lowlight } from "@reintersect/tiptap/isomorphic/codeBlock";
  import * as Select from "@reintersect/ui/components/Select";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    language: string | null;
    onLanguageChange: (language: string | null) => void;
  }

  const { language, onLanguageChange }: Props = $props();

  /** Select values must be non-empty strings; this sentinel maps to a null language attr. */
  const PLAINTEXT_VALUE = "plaintext";

  const languageOptions = $derived(
    lowlight
      .listLanguages()
      .filter((lang) => lang !== language && lang !== PLAINTEXT_VALUE)
      .sort((a, b) => formatLanguageLabel(a).localeCompare(formatLanguageLabel(b))),
  );

  const value = $derived(language ?? PLAINTEXT_VALUE);

  const handleValueChange = (newValue: string) => {
    onLanguageChange(newValue === PLAINTEXT_VALUE ? null : newValue);
  };
</script>

<Select.Root type="single" {value} onValueChange={handleValueChange}>
  <Select.Trigger
    class={cn(
      "h-7 w-auto gap-1 rounded-none border-none bg-transparent px-2 py-0 text-xs text-muted-foreground shadow-none",
      "ring-offset-primary-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    )}
    aria-label={m.editor_code_block_language_label()}
  >
    {formatLanguageLabel(language)}
  </Select.Trigger>
  <Select.Content
    class={cn(
      "max-h-72 min-w-44 overflow-y-auto rounded-xl border-card-foreground/15 bg-primary-foreground p-1 text-primary shadow-lg",
      "backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75",
    )}
  >
    {#if language && language !== PLAINTEXT_VALUE}
      <Select.Item
        value={language}
        class="rounded-lg py-1.5 pl-7 pr-2 text-xs text-primary data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary"
      >
        {formatLanguageLabel(language)}
      </Select.Item>
    {/if}
    <Select.Item
      value={PLAINTEXT_VALUE}
      class="rounded-lg py-1.5 pl-7 pr-2 text-xs text-primary data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary"
    >
      <!-- i18n-ignore: code-block language name -->
      Plaintext
    </Select.Item>
    {#each languageOptions as lang (lang)}
      <Select.Item
        value={lang}
        class="rounded-lg py-1.5 pl-7 pr-2 text-xs text-primary data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary"
      >
        {formatLanguageLabel(lang)}
      </Select.Item>
    {/each}
  </Select.Content>
</Select.Root>
