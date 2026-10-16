import type { ComponentRenderConfig } from "@humanspeak/svelte-render";

export type ItemSlotName = "leading" | "title" | "description" | "trailing";

export type ItemSlots = { readonly [Slot in ItemSlotName]?: ComponentRenderConfig | undefined };
