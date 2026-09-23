<script lang="ts">
  import * as DropdownContextMenu from "./";

  interface Props {
    contextMenuOpen?: boolean;
    dropdownOpen?: boolean;
    mobileAccessibleLabel?: string;
  }

  let {
    contextMenuOpen = $bindable(false),
    dropdownOpen = $bindable(false),
    mobileAccessibleLabel,
  }: Props = $props();

  let value = $state("relevant");
</script>

<DropdownContextMenu.Root bind:contextMenuOpen bind:dropdownOpen>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>Filter activity</DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content preventScroll={false} {mobileAccessibleLabel}>
    <DropdownContextMenu.RadioGroup bind:value>
      <DropdownContextMenu.RadioItem value="all" closeOnSelect={false}>
        All activity
      </DropdownContextMenu.RadioItem>
      <DropdownContextMenu.RadioItem value="relevant" closeOnSelect={false}>
        Relevant activity
      </DropdownContextMenu.RadioItem>
      <DropdownContextMenu.RadioItem
        value="mentions"
        aria-label="Mentions only"
        closeOnSelect={false}
      >
        Mentions
      </DropdownContextMenu.RadioItem>
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<output data-testid="selected-value">{value}</output>
