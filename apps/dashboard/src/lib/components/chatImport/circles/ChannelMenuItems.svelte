<script lang="ts">
  import type { ChannelMenuAction } from "./pickerModel";
  import type { PickerRequest } from "./workbenchState.svelte";
  import ArrowRightLeft from "@lucide/svelte/icons/arrow-right-left";
  import CirclePlus from "@lucide/svelte/icons/circle-plus";
  import Hash from "@lucide/svelte/icons/hash";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { Match, Option } from "effect";
  import MenuCirclePicker from "./MenuCirclePicker.svelte";
  import { channelMenuActions, livePlacement } from "./pickerModel";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    channelId: string;
  }

  const { channelId }: Props = $props();

  const workbench = useWorkbench();
  const { draft, actions } = workbench;

  const menuItems = $derived({
    move: { label: m.chat_import_move_to(), icon: ArrowRightLeft },
    fold: { label: m.chat_import_turn_into_conversation(), icon: MessagesSquare },
    unfold: { label: m.chat_import_make_channel(), icon: Hash },
    leave: { label: workbench.copy.leaveIn, icon: Undo2 },
    into: { label: m.chat_import_bring_back_into(), icon: ArrowRightLeft },
    ownCircle: { label: m.chat_import_bring_back_own_circle(), icon: CirclePlus },
  });

  const items = $derived(channelMenuActions(draft, channelId));
  const placement = $derived(livePlacement(draft, channelId));
  const moveRequest = $derived<PickerRequest>({
    kind: "move",
    ids: [channelId],
    mode: Option.exists(placement, ({ kind }) => kind === "fold") ? "folds" : "channels",
    bulk: false,
  });
  const intoRequest = $derived<PickerRequest>({
    kind: "move",
    ids: [channelId],
    mode: "bringBack",
    bulk: false,
  });

  const inCircle = (apply: (key: string) => unknown) =>
    Option.map(placement, ({ key }) => apply(key));

  const run = (action: Exclude<ChannelMenuAction, "move" | "into">) =>
    Match.value(action).pipe(
      Match.when("fold", () => inCircle((key) => actions.fold(channelId, key))),
      Match.when("unfold", () => inCircle((key) => actions.unfold(channelId, key))),
      Match.when("leave", () => actions.leave([channelId])),
      Match.when("ownCircle", () => actions.asOwnCircle(channelId)),
      Match.exhaustive,
    );
</script>

{#each items as action (action)}
  {@const item = menuItems[action]}
  {#if action === "move"}
    <MenuCirclePicker request={moveRequest} label={item.label} icon={item.icon} />
  {:else if action === "into"}
    <MenuCirclePicker request={intoRequest} label={item.label} icon={item.icon} />
  {:else}
    <DropdownContextMenu.Item onSelect={() => run(action)}>
      <item.icon class="mr-2" aria-hidden="true" />
      <span>{item.label}</span>
    </DropdownContextMenu.Item>
  {/if}
{/each}
