<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { ACTION_LINE, CODE, CODE_FILE } from "./content";
</script>

<div class="dev-code">
  <div class="dev-code-bar">
    <span class="dev-code-tab">
      <Icon id="file-code" size={14} />
      {CODE_FILE}
    </span>
  </div>
  <ol class="dev-code-lines">
    {#each CODE as line, index (line.id)}
      <li
        class="dev-code-line"
        style:--line={index}
        style:--indent={line.indent}
        data-dev-action={line.id === ACTION_LINE ? "" : undefined}
      >
        <span class="dev-code-text">
          {#each line.parts as [tone, text], part (part)}
            <span data-tone={tone}>{text}</span>
          {/each}
        </span>
      </li>
    {/each}
  </ol>
</div>
