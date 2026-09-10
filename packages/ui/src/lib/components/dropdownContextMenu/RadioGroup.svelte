<script lang="ts">
  import {
    ContextMenu as ContextMenuPrimitive,
    DropdownMenu as DropdownMenuPrimitive,
  } from "bits-ui";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import { setActionSheetRadio, useActionSheet } from "./actionSheet";

  const contextOrDropdown = whichOne();
  const sheet = useActionSheet();
  const name = $props.id();

  let {
    ref = $bindable(null),
    value = $bindable(),
    children,
    onValueChange,
    ...restProps
  }: DropdownMenuPrimitive.RadioGroupProps = $props();

  setActionSheetRadio({
    name,
    get value() {
      return value;
    },
    select: (nextValue) => {
      value = nextValue;
      onValueChange?.(nextValue);
    },
  });
</script>

{#if sheet}
  <div
    role="radiogroup"
    bind:this={ref}
    class={restProps.class}
    aria-label={restProps["aria-label"]}
  >
    {@render children?.()}
  </div>
{:else if contextOrDropdown === "contextMenu"}
  <ContextMenuPrimitive.RadioGroup bind:ref bind:value {onValueChange} {...restProps}>
    {@render children?.()}
  </ContextMenuPrimitive.RadioGroup>
{:else}
  <DropdownMenuPrimitive.RadioGroup bind:ref bind:value {onValueChange} {...restProps}>
    {@render children?.()}
  </DropdownMenuPrimitive.RadioGroup>
{/if}
