import type { SetupItemId } from "./items";
import AtSign from "@lucide/svelte/icons/at-sign";
import Blocks from "@lucide/svelte/icons/blocks";
import Gavel from "@lucide/svelte/icons/gavel";
import Mail from "@lucide/svelte/icons/mail";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import Plug from "@lucide/svelte/icons/plug";
import Workflow from "@lucide/svelte/icons/workflow";

export type SetupIcon = typeof Plug;

export const SETUP_ITEM_ICONS: Record<SetupItemId, SetupIcon> = {
  plan: Plug,
  invite: Mail,
  domain: AtSign,
  integrations: Blocks,
  connectors: Workflow,
  "first-post": MessagesSquare,
  decision: Gavel,
};
