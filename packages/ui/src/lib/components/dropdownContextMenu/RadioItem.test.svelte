<script lang="ts">
  import * as DropdownContextMenu from "./";

  interface Props {
    contextMenuOpen?: boolean;
    dropdownOpen?: boolean;
  }

  let { contextMenuOpen = $bindable(false), dropdownOpen = $bindable(false) }: Props = $props();

  let value = $state("relevant");
</script>

<DropdownContextMenu.Root bind:contextMenuOpen bind:dropdownOpen>
  <DropdownContextMenu.Area>
    <span>Target</span>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content preventScroll={false}>
    <DropdownContextMenu.RadioGroup bind:value>
      <DropdownContextMenu.RadioItem value="all" closeOnSelect={false}>
        All activity
      </DropdownContextMenu.RadioItem>
      <DropdownContextMenu.RadioItem value="relevant" closeOnSelect={false}>
        Relevant activity
      </DropdownContextMenu.RadioItem>
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<output data-testid="selected-value">{value}</output>
