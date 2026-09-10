<script lang="ts">
  import * as Dialog from "#lib/components/ui/dialog/index.js";
  import * as Menu from "./";

  interface Props {
    onSelect?: () => void;
    opensDialog?: boolean;
    onOpenChange?: (open: boolean) => void;
    closeOnSelect?: boolean;
    disabled?: boolean;
    deferSelectUntilClosed?: boolean;
    closeRadioOnSelect?: boolean;
  }

  const {
    onSelect,
    opensDialog = false,
    onOpenChange,
    closeOnSelect = true,
    disabled = false,
    deferSelectUntilClosed = false,
    closeRadioOnSelect = false,
  }: Props = $props();

  let destinationOpen = $state(false);
  let selectedMode = $state("all");

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
</script>

<Menu.Root bind:dropdownOpen bind:contextMenuOpen onDropdownOpenChange={onOpenChange}>
  <Menu.Area>
    <Menu.Button>More options</Menu.Button>
  </Menu.Area>
  <Menu.Content mobileAccessibleLabel="Reply actions">
    <Menu.Item
      onSelect={() => {
        onSelect?.();
        if (opensDialog) destinationOpen = true;
      }}
      {closeOnSelect}
      {disabled}
      {deferSelectUntilClosed}
      >Copy link</Menu.Item
    >
    <Menu.Sub mobileTitle="Notifications">
      <Menu.SubTrigger>Notifications</Menu.SubTrigger>
      <Menu.SubContent>
        <Menu.RadioGroup bind:value={selectedMode} aria-label="Notification mode">
          <Menu.RadioItem value="all" closeOnSelect={closeRadioOnSelect}
            >All activity</Menu.RadioItem
          >
          <Menu.RadioItem value="relevant" closeOnSelect={closeRadioOnSelect} {onSelect}
            >Relevant activity</Menu.RadioItem
          >
          <Menu.RadioItem value="disabled" disabled>Unavailable mode</Menu.RadioItem>
        </Menu.RadioGroup>
      </Menu.SubContent>
    </Menu.Sub>
    <Menu.Separator />
    <Menu.Group>
      <Menu.GroupHeading>Personal</Menu.GroupHeading>
      <Menu.Item destructive>Delete reply</Menu.Item>
    </Menu.Group>
  </Menu.Content>
</Menu.Root>

<output data-testid="open-state">{dropdownOpen || contextMenuOpen}</output>

<Dialog.Root bind:open={destinationOpen}>
  <Dialog.Content>
    <Dialog.Title>Destination</Dialog.Title>
    <Dialog.Description>Choose whether to continue.</Dialog.Description>
    <Dialog.Close>Cancel destination</Dialog.Close>
  </Dialog.Content>
</Dialog.Root>
