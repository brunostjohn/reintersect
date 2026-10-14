<script lang="ts">
  import type { MovePreviewLine } from "./moveRequests";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    Input,
    RadioGroup,
    ResponsiveDialog,
    Skeleton,
    useIsPhone,
  } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { DM_MOVE_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import MovePreviewList from "./MovePreviewList.svelte";
  import { circleLabel, isMoveTarget } from "./moveRequests";
  import { defaultMoveTitle } from "./moveSelection";

  interface Props {
    open: boolean;
    partnerId: string;
    partnerName: string;
    lines: ReadonlyArray<MovePreviewLine>;
    now?: number;
    onsent: () => void;
  }

  let { open = $bindable(), partnerId, partnerName, lines, now, onsent }: Props = $props();

  const id = $props.id();
  const isPhone = useIsPhone();
  const circlesQuery = useZeroQuery(() => queries.dmContext.sharedCircles({ partnerId }));
  const request = useZeroMutation(() => ({
    mutator: mutators.dm.requestMove,
    errorMessage: m.dm_extras_move_request_failed(),
    onSuccess: () => onsent(),
  }));

  let picked = $state<string | null>(null);
  let title = $state(untrack(() => defaultMoveTitle(lines[0]?.text ?? "")));
  let attempted = $state(false);

  const targets = $derived(Array.filter(circlesQuery.current ?? [], isMoveTarget));
  const pickedTarget = $derived(targets.find(({ id: circleId }) => circleId === picked));
  const onlyTarget = $derived(targets.length === 1 ? targets[0] : undefined);
  const selected = $derived(pickedTarget ?? onlyTarget);
  const teamId = $derived(selected?.id ?? null);
  const untitled = $derived(title.trim() === "");
  const notice = $derived.by(() => {
    if (selected === undefined) return "";

    return partnerName
      ? m.dm_extras_move_notice({ name: partnerName, circle: circleLabel(selected) })
      : m.dm_extras_move_notice_unnamed({ circle: circleLabel(selected) });
  });
  const status = $derived.by(() => {
    if (targets.length > 0) return "ready";
    if (circlesQuery.error !== undefined) return "error";

    return circlesQuery.complete ? "empty" : "loading";
  });
  const emptyLine = $derived.by(() => {
    if (status === "error") return m.dm_extras_move_circles_failed();

    return partnerName
      ? m.dm_extras_move_no_circles({ name: partnerName })
      : m.dm_extras_move_no_circles_unnamed();
  });

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    attempted = true;

    if (teamId === null || untitled || request.isPending) return;

    void request.mutate({
      id: createId(),
      partnerMemberId: partnerId,
      teamId,
      messageIds: Array.map(lines, ({ messageId }) => messageId),
      title: title.trim(),
      systemMessageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      createdAt: Date.now(),
    });
  };
</script>

<ResponsiveDialog.Root bind:open drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    class="gap-0 p-0 sm:max-w-[30rem] sm:rounded-xl"
    drawerClass="max-h-[92dvh]"
    dialogClass="max-h-[calc(100dvh-2rem)] overflow-y-auto"
  >
    <form class="flex min-h-0 flex-col" onsubmit={submit} data-dm-move-dialog={status}>
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base">
          {m.dm_extras_move_dialog_title()}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-sm text-pretty">
          {#if status === "empty" || status === "error"}
            <span class="flex items-start gap-1.5" role={status === "error" ? "alert" : undefined}>
              {#if status === "error"}
                <CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {/if}
              {emptyLine}
            </span>
          {:else if partnerName}
            {m.dm_extras_move_dialog_description({ name: partnerName })}
          {:else}
            {m.dm_extras_move_dialog_description_unnamed()}
          {/if}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      {#if status === "loading"}
        <div class="flex flex-col gap-2 px-5 pb-5" aria-hidden="true">
          <Skeleton class="h-10 w-full rounded-md" />
          <Skeleton class="h-10 w-full rounded-md" />
          <Skeleton class="h-24 w-full rounded-lg" />
        </div>
      {:else if status === "ready"}
        <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5">
          <div class="flex flex-col gap-1.5">
            <p id={`${id}-circle`} class="text-xs font-medium leading-4 text-muted-foreground">
              {m.dm_extras_move_circle_label()}
            </p>
            <RadioGroup.Root
              value={teamId ?? ""}
              onValueChange={(value) => (picked = value)}
              aria-labelledby={`${id}-circle`}
              class="max-h-44 gap-0 overflow-y-auto overscroll-contain rounded-xl border border-border/70 p-1"
            >
              {#each targets as circle (circle.id)}
                <label
                  for={`${id}-${circle.id}`}
                  class="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors hover:bg-muted/50 has-[[data-state=checked]]:bg-muted/60"
                >
                  <span class="w-5 shrink-0 text-center text-base leading-none" aria-hidden="true">
                    {circle.emoji}
                  </span>
                  <span class="min-w-0 flex-1 select-none truncate">{circle.name}</span>
                  <RadioGroup.Item id={`${id}-${circle.id}`} value={circle.id} class="shrink-0" />
                </label>
              {/each}
            </RadioGroup.Root>
            {#if attempted && teamId === null}
              <p class="text-xs text-destructive" role="alert">
                {m.dm_extras_move_circle_required()}
              </p>
            {/if}
          </div>

          <div class="flex flex-col gap-1.5">
            <label for={`${id}-title`} class="text-xs font-medium leading-4 text-muted-foreground">
              {m.dm_extras_move_title_label()}
            </label>
            <Input
              id={`${id}-title`}
              bind:value={title}
              maxlength={DM_MOVE_TITLE_MAX_LENGTH}
              placeholder={m.dm_extras_move_title_placeholder()}
              aria-invalid={attempted && untitled}
              autocomplete="off"
            />
            {#if attempted && untitled}
              <p class="text-xs text-destructive" role="alert">
                {m.dm_extras_move_title_required()}
              </p>
            {/if}
          </div>

          <div class="flex min-h-0 flex-col gap-1.5">
            <div class="flex items-center justify-between gap-2">
              <p class="text-xs font-medium leading-4 text-muted-foreground">
                {m.dm_extras_move_preview_label()}
              </p>
              <p class="text-xs leading-4 tabular-nums text-muted-foreground">
                {m.common_counts_messages({ count: lines.length })}
              </p>
            </div>
            <div
              class="max-h-56 overflow-y-auto overscroll-contain rounded-xl border border-border/70 bg-muted/30 p-3"
            >
              <MovePreviewList {lines} now={now ?? Date.now()} />
            </div>
          </div>
        </div>

        <ResponsiveDialog.Footer
          class="flex-col items-stretch gap-2 p-5 pt-4 sm:flex-col sm:space-x-0"
          drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <div class="flex items-center justify-end gap-2">
            {#if !isPhone.current}
              <Button variant="ghost" onclick={() => (open = false)}>
                {m.common_actions_cancel()}
              </Button>
            {/if}
            <Button
              type="submit"
              class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 max-sm:w-full sm:min-h-10"
            >
              {m.dm_extras_move_submit()}
            </Button>
          </div>
          <p
            class="min-h-4 text-pretty text-xs leading-4 text-muted-foreground sm:text-right"
            aria-live="polite"
            data-dm-move-notice=""
          >
            {notice}
          </p>
        </ResponsiveDialog.Footer>
      {/if}
    </form>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
