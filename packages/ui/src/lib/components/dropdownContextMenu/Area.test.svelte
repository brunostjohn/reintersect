<script lang="ts">
  import * as DropdownContextMenu from "./";
</script>

<button data-testid="before-passive-area" type="button">Before passive area</button>

<DropdownContextMenu.ContextRoot>
  <DropdownContextMenu.Area>
    <span>Passive text</span>
    <textarea data-testid="nested-editor">Editor</textarea>
    <button type="button">Nested button</button>
    <a href="/nested">Nested link</a>
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Passive action</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.ContextRoot>

<button data-testid="after-passive-area" type="button">After passive area</button>

<DropdownContextMenu.ContextRoot>
  <DropdownContextMenu.Area>
    {#snippet child({ props })}
      <button {...props} tabindex="0" type="button">Custom trigger</button>
    {/snippet}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item>Custom action</DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.ContextRoot>
