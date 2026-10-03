<script lang="ts">
  import type { CircleMenuAction } from "./pickerModel";
  import type { DraftCircle } from "./types";
  import CircleOff from "@lucide/svelte/icons/circle-off";
  import CirclePlus from "@lucide/svelte/icons/circle-plus";
  import Globe from "@lucide/svelte/icons/globe";
  import Lock from "@lucide/svelte/icons/lock";
  import Merge from "@lucide/svelte/icons/merge";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { Match } from "effect";
  import MenuCirclePicker from "./MenuCirclePicker.svelte";
  import { circleMenuActions } from "./pickerModel";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    circle: DraftCircle;
  }

  const { circle }: Props = $props();

  const { draft, ui, actions } = useWorkbench();

  const MENU_ITEMS = {
    rename: { label: m.common_actions_rename(), icon: Pencil },
    merge: { label: m.slack_import_merge_into(), icon: Merge },
    exclude: { label: m.slack_import_dont_create(), icon: CircleOff },
    include: { label: m.slack_import_create_it(), icon: CirclePlus },
    makePrivate: { label: m.slack_import_make_private(), icon: Lock },
    makePublic: { label: m.slack_import_make_public(), icon: Globe },
    remove: { label: m.slack_import_remove_circle(), icon: Trash2 },
  } as const;

  const items = $derived(circleMenuActions(circle, draft.overview.circles.length));

  const rename = () => {
    ui.menu.focusAfterClose(ui.focus.toName);
    ui.open({ kind: "circle", key: circle.key });
  };

  const run = (action: Exclude<CircleMenuAction, "merge">) =>
    Match.value(action).pipe(
      Match.when("rename", rename),
      Match.when("exclude", () => actions.setIncluded(circle.key, false)),
      Match.when("include", () => actions.setIncluded(circle.key, true)),
      Match.when("makePrivate", () => actions.setVisibility(circle.key, "private")),
      Match.when("makePublic", () => actions.setVisibility(circle.key, "public")),
      Match.when("remove", () => actions.removeCircle(circle.key)),
      Match.exhaustive,
    );
</script>

{#each items as action (action)}
  {@const item = MENU_ITEMS[action]}
  {#if action === "merge"}
    <MenuCirclePicker
      request={{ kind: "merge", key: circle.key }}
      label={item.label}
      icon={item.icon}
    />
  {:else}
    <DropdownContextMenu.Item onSelect={() => run(action)}>
      <item.icon class="mr-2" aria-hidden="true" />
      <span>{item.label}</span>
    </DropdownContextMenu.Item>
  {/if}
{/each}
