<script lang="ts">
  import type { Snippet } from "svelte";
  import { getContext, untrack } from "svelte";
  import {
    dropdownOrContextMenuContextKey,
    onInteractOutsideContextKey,
  } from "#lib/components/dropdownContextMenu/utils/contextKeys.js";
  import { getContextMenuInvocationState } from "#lib/components/dropdownContextMenu/utils/contextMenuInvocation.js";
  import { whichOne } from "#lib/components/dropdownContextMenu/utils/validateContext.js";
  import * as ContextMenu from "#lib/components/ui/context-menu/index.js";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import OverlayClosed from "#lib/components/ui/overlayClosed.svelte";
  import { IsPhone } from "#lib/hooks/is-mobile.svelte.js";
  import ActionSheet from "./ActionSheet.svelte";

  type Side = "top" | "bottom" | "left" | "right";
  type Align = "start" | "center" | "end";
  type EscapeKeydownBehavior =
    | "close"
    | "ignore"
    | "defer-otherwise-close"
    | "defer-otherwise-ignore";
  type InteractOutsideBehavior =
    | "close"
    | "ignore"
    | "defer-otherwise-close"
    | "defer-otherwise-ignore";
  type UpdatePositionStrategy = "optimized" | "always";
  type Strategy = "fixed" | "absolute";
  type Dir = "ltr" | "rtl";
  type Sticky = "partial" | "always";

  interface ChildSnippetProps {
    wrapperProps: Record<string, unknown>;
    props: Record<string, unknown>;
    open: boolean;
  }

  interface Props {
    mobileAccessibleLabel?: string;
    // Refs & children
    children?: Snippet;
    child?: Snippet<[ChildSnippetProps]>;
    contextMenuRef?: HTMLDivElement | null;
    dropdownRef?: HTMLDivElement | null;

    // Positioning/collisions - Shared
    alignOffset?: number;
    contextMenuAlignOffset?: number;
    dropdownAlignOffset?: number;
    arrowPadding?: number;
    contextMenuArrowPadding?: number;
    dropdownArrowPadding?: number;
    avoidCollisions?: boolean;
    contextMenuAvoidCollisions?: boolean;
    dropdownAvoidCollisions?: boolean;
    collisionBoundary?: Element | null;
    contextMenuCollisionBoundary?: Element | null;
    dropdownCollisionBoundary?: Element | null;
    collisionPadding?: number | Partial<Record<Side, number>>;
    contextMenuCollisionPadding?: number | Partial<Record<Side, number>>;
    dropdownCollisionPadding?: number | Partial<Record<Side, number>>;
    sticky?: Sticky;
    contextMenuSticky?: Sticky;
    dropdownSticky?: Sticky;
    hideWhenDetached?: boolean;
    contextMenuHideWhenDetached?: boolean;
    dropdownHideWhenDetached?: boolean;
    updatePositionStrategy?: UpdatePositionStrategy;
    contextMenuUpdatePositionStrategy?: UpdatePositionStrategy;
    dropdownUpdatePositionStrategy?: UpdatePositionStrategy;
    strategy?: Strategy;
    contextMenuStrategy?: Strategy;
    dropdownStrategy?: Strategy;
    customAnchor?: string | HTMLElement | null;
    contextMenuCustomAnchor?: string | HTMLElement | null;
    dropdownCustomAnchor?: string | HTMLElement | null;

    // DropdownMenu.Content specific positioning
    dropdownSide?: Side;
    dropdownSideOffset?: number;
    dropdownAlign?: Align;

    // Dismissible layer & focus - Shared
    preventScroll?: boolean;
    contextMenuPreventScroll?: boolean;
    dropdownPreventScroll?: boolean;
    onEscapeKeydown?: (event: KeyboardEvent) => void;
    contextMenuOnEscapeKeydown?: (event: KeyboardEvent) => void;
    dropdownOnEscapeKeydown?: (event: KeyboardEvent) => void;
    escapeKeydownBehavior?: EscapeKeydownBehavior;
    contextMenuEscapeKeydownBehavior?: EscapeKeydownBehavior;
    dropdownEscapeKeydownBehavior?: EscapeKeydownBehavior;
    onInteractOutside?: (event: PointerEvent) => void;
    contextMenuOnInteractOutside?: (event: PointerEvent) => void;
    dropdownOnInteractOutside?: (event: PointerEvent) => void;
    onFocusOutside?: (event: FocusEvent) => void;
    contextMenuOnFocusOutside?: (event: FocusEvent) => void;
    dropdownOnFocusOutside?: (event: FocusEvent) => void;
    interactOutsideBehavior?: InteractOutsideBehavior;
    contextMenuInteractOutsideBehavior?: InteractOutsideBehavior;
    dropdownInteractOutsideBehavior?: InteractOutsideBehavior;
    onOpenAutoFocus?: (event: Event) => void;
    contextMenuOnOpenAutoFocus?: (event: Event) => void;
    dropdownOnOpenAutoFocus?: (event: Event) => void;
    onCloseAutoFocus?: (event: Event) => void;
    contextMenuOnCloseAutoFocus?: (event: Event) => void;
    dropdownOnCloseAutoFocus?: (event: Event) => void;
    trapFocus?: boolean;
    contextMenuTrapFocus?: boolean;
    dropdownTrapFocus?: boolean;
    preventOverflowTextSelection?: boolean;
    contextMenuPreventOverflowTextSelection?: boolean;
    dropdownPreventOverflowTextSelection?: boolean;
    dir?: Dir;

    // Rendering/looping - Shared
    forceMount?: boolean;
    contextMenuForceMount?: boolean;
    dropdownForceMount?: boolean;
    loop?: boolean;
    contextMenuLoop?: boolean;
    dropdownLoop?: boolean;

    // Styling
    class?: string;
    contextMenuClass?: string;
    dropdownClass?: string;
  }

  let {
    mobileAccessibleLabel,
    // Refs & children
    children,
    child,
    contextMenuRef = $bindable(null),
    dropdownRef = $bindable(null),

    // Positioning/collisions - Shared
    alignOffset = 0,
    contextMenuAlignOffset,
    dropdownAlignOffset,
    arrowPadding = 0,
    contextMenuArrowPadding,
    dropdownArrowPadding,
    avoidCollisions = true,
    contextMenuAvoidCollisions,
    dropdownAvoidCollisions,
    collisionBoundary,
    contextMenuCollisionBoundary,
    dropdownCollisionBoundary,
    collisionPadding = 0,
    contextMenuCollisionPadding,
    dropdownCollisionPadding,
    sticky = "partial",
    contextMenuSticky,
    dropdownSticky,
    hideWhenDetached = true,
    contextMenuHideWhenDetached,
    dropdownHideWhenDetached,
    updatePositionStrategy = "optimized",
    contextMenuUpdatePositionStrategy,
    dropdownUpdatePositionStrategy,
    strategy = "fixed",
    contextMenuStrategy,
    dropdownStrategy,
    customAnchor = null,
    contextMenuCustomAnchor,
    dropdownCustomAnchor,

    // DropdownMenu.Content specific positioning
    dropdownSide = "bottom",
    dropdownSideOffset = 0,
    dropdownAlign = "start",

    // Dismissible layer & focus - Shared
    preventScroll = true,
    contextMenuPreventScroll,
    dropdownPreventScroll,
    onEscapeKeydown,
    contextMenuOnEscapeKeydown,
    dropdownOnEscapeKeydown,
    escapeKeydownBehavior = "close",
    contextMenuEscapeKeydownBehavior,
    dropdownEscapeKeydownBehavior,
    onInteractOutside,
    contextMenuOnInteractOutside,
    dropdownOnInteractOutside,
    onFocusOutside,
    contextMenuOnFocusOutside,
    dropdownOnFocusOutside,
    interactOutsideBehavior = "close",
    contextMenuInteractOutsideBehavior,
    dropdownInteractOutsideBehavior,
    onOpenAutoFocus,
    contextMenuOnOpenAutoFocus,
    dropdownOnOpenAutoFocus,
    onCloseAutoFocus,
    contextMenuOnCloseAutoFocus,
    dropdownOnCloseAutoFocus,
    trapFocus = true,
    contextMenuTrapFocus,
    dropdownTrapFocus,
    preventOverflowTextSelection = true,
    contextMenuPreventOverflowTextSelection,
    dropdownPreventOverflowTextSelection,
    dir = "ltr",

    // Rendering/looping - Shared
    forceMount = false,
    contextMenuForceMount,
    dropdownForceMount,
    loop = false,
    contextMenuLoop,
    dropdownLoop,

    // Styling
    class: className,
    contextMenuClass: contextMenuClassName,
    dropdownClass: dropdownClassName,
  }: Props = $props();

  const contextOrDropdown = whichOne();
  const phone = untrack(() => (mobileAccessibleLabel === undefined ? undefined : new IsPhone()));
  const mobileSheet = $derived(mobileAccessibleLabel !== undefined && phone?.current);
  const contextMenuInvocation = getContextMenuInvocationState();

  const ctx = getContext<{ triggerElement: HTMLDivElement | null }>(
    dropdownOrContextMenuContextKey,
  );

  const onInteractOutsideCtx = getContext<
    ((...args: Parameters<NonNullable<Props["onInteractOutside"]>>) => void) | undefined
  >(onInteractOutsideContextKey);
</script>

{#if mobileSheet && mobileAccessibleLabel}
  <ActionSheet
    title={mobileAccessibleLabel}
    onOpenAutoFocus={contextOrDropdown === "dropdownMenu"
      ? (dropdownOnOpenAutoFocus ?? onOpenAutoFocus)
      : (contextMenuOnOpenAutoFocus ?? onOpenAutoFocus)}
    onCloseAutoFocus={contextOrDropdown === "dropdownMenu"
      ? (dropdownOnCloseAutoFocus ?? onCloseAutoFocus)
      : (contextMenuOnCloseAutoFocus ?? onCloseAutoFocus)}
  >
    {@render children?.()}
  </ActionSheet>
{:else if contextOrDropdown === "dropdownMenu"}
  <Dropdown.Content
    bind:ref={dropdownRef}
    alignOffset={dropdownAlignOffset ?? alignOffset}
    side={dropdownSide}
    sideOffset={dropdownSideOffset}
    align={dropdownAlign}
    arrowPadding={dropdownArrowPadding ?? arrowPadding}
    class={dropdownClassName ?? className}
    avoidCollisions={dropdownAvoidCollisions ?? avoidCollisions}
    collisionBoundary={dropdownCollisionBoundary ?? collisionBoundary}
    collisionPadding={dropdownCollisionPadding ?? collisionPadding}
    sticky={dropdownSticky ?? sticky}
    hideWhenDetached={dropdownHideWhenDetached ?? hideWhenDetached}
    updatePositionStrategy={dropdownUpdatePositionStrategy ?? updatePositionStrategy}
    strategy={dropdownStrategy ?? strategy}
    customAnchor={dropdownCustomAnchor ?? customAnchor ?? ctx.triggerElement}
    preventScroll={dropdownPreventScroll ?? preventScroll}
    onEscapeKeydown={dropdownOnEscapeKeydown ?? onEscapeKeydown}
    escapeKeydownBehavior={dropdownEscapeKeydownBehavior ?? escapeKeydownBehavior}
    onInteractOutside={(...args) => {
      onInteractOutsideCtx?.(...args);
      dropdownOnInteractOutside?.(...args);
      onInteractOutside?.(...args);
    }}
    onFocusOutside={dropdownOnFocusOutside ?? onFocusOutside}
    interactOutsideBehavior={dropdownInteractOutsideBehavior ?? interactOutsideBehavior}
    onOpenAutoFocus={dropdownOnOpenAutoFocus ?? onOpenAutoFocus}
    onCloseAutoFocus={dropdownOnCloseAutoFocus ?? onCloseAutoFocus}
    trapFocus={dropdownTrapFocus ?? trapFocus}
    preventOverflowTextSelection={dropdownPreventOverflowTextSelection ??
      preventOverflowTextSelection}
    {dir}
    forceMount={dropdownForceMount ?? forceMount}
    loop={dropdownLoop ?? loop}
    {child}
  >
    {@render children?.()}
  </Dropdown.Content>
{/if}

{#if !mobileSheet && contextOrDropdown === "contextMenu"}
  <ContextMenu.Content
    bind:ref={contextMenuRef}
    alignOffset={contextMenuAlignOffset ?? alignOffset}
    arrowPadding={contextMenuArrowPadding ?? arrowPadding}
    class={contextMenuClassName ?? className}
    avoidCollisions={contextMenuAvoidCollisions ?? avoidCollisions}
    collisionBoundary={contextMenuCollisionBoundary ?? collisionBoundary}
    collisionPadding={contextMenuCollisionPadding ?? collisionPadding}
    sticky={contextMenuSticky ?? sticky}
    hideWhenDetached={contextMenuHideWhenDetached ?? hideWhenDetached}
    updatePositionStrategy={contextMenuUpdatePositionStrategy ?? updatePositionStrategy}
    strategy={contextMenuStrategy ?? strategy}
    customAnchor={contextMenuCustomAnchor ?? customAnchor}
    preventScroll={contextMenuPreventScroll ?? preventScroll}
    onEscapeKeydown={contextMenuOnEscapeKeydown ?? onEscapeKeydown}
    escapeKeydownBehavior={contextMenuEscapeKeydownBehavior ?? escapeKeydownBehavior}
    onInteractOutside={contextMenuOnInteractOutside ?? onInteractOutside}
    onFocusOutside={contextMenuOnFocusOutside ?? onFocusOutside}
    interactOutsideBehavior={contextMenuInteractOutsideBehavior ?? interactOutsideBehavior}
    onOpenAutoFocus={contextMenuOnOpenAutoFocus ?? onOpenAutoFocus}
    onCloseAutoFocus={contextMenuOnCloseAutoFocus ?? onCloseAutoFocus}
    trapFocus={contextMenuTrapFocus ?? trapFocus}
    preventOverflowTextSelection={contextMenuPreventOverflowTextSelection ??
      preventOverflowTextSelection}
    {dir}
    forceMount={contextMenuForceMount ?? forceMount}
    loop={contextMenuLoop ?? loop}
    {child}
  >
    {@render children?.()}
    <OverlayClosed onClosed={contextMenuInvocation.clear} />
  </ContextMenu.Content>
{/if}
