<script lang="ts">
  import type { AppInstallKind } from "./types";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    kind: AppInstallKind;
    workspaceName: string;
    disabled?: boolean;
    onchange: (kind: AppInstallKind) => void;
  }

  const { kind, workspaceName, disabled = false, onchange }: Props = $props();

  const groupName = $props.id();
  const options = $derived([
    {
      kind: "workspace" as const,
      label: m.apps_install_kind_workspace({ workspace: workspaceName }),
      hint: m.apps_install_kind_workspace_hint(),
    },
    {
      kind: "dev" as const,
      label: m.apps_install_kind_dev(),
      hint: m.apps_install_kind_dev_hint(),
    },
  ]);
</script>

<fieldset class="flex min-w-0 flex-col gap-2" {disabled}>
  <legend class="mb-2 text-[13px] font-medium text-muted-foreground">
    {m.apps_install_kind_label()}
  </legend>
  <div class="grid gap-2 sm:grid-cols-2">
    {#each options as option (option.kind)}
      <label
        class="flex cursor-pointer gap-3 rounded-xl border bg-background p-3 transition-colors has-[:checked]:border-foreground/30 has-[:checked]:bg-muted/50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background [@media(hover:hover)]:hover:bg-muted/40"
      >
        <span class="flex h-[1lh] shrink-0 items-center text-sm">
          <input
            type="radio"
            name={groupName}
            value={option.kind}
            checked={kind === option.kind}
            onchange={() => onchange(option.kind)}
            class="m-0 size-4 accent-foreground focus-visible:outline-none"
          >
        </span>
        <span class="flex min-w-0 flex-col gap-0.5">
          <span class="text-sm font-medium">{option.label}</span>
          <span class="text-pretty text-[13px] text-muted-foreground">{option.hint}</span>
        </span>
      </label>
    {/each}
  </div>
</fieldset>
