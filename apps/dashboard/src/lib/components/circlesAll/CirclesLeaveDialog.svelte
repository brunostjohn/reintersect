<script lang="ts">
  import type { CirclesAllSignal } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { isEveryoneCircle } from "@reintersect/effect/schema";
  import { Button, Dialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    signals: ReadonlyArray<CirclesAllSignal>;
    open: boolean;
    onLeft?: (count: number) => void;
  }

  let { signals, open = $bindable(), onLeft }: Props = $props();

  const leave = useZeroMutation(() => ({
    mutator: mutators.teamMember.leave,
    errorMessage: m.circles_leave_failed(),
  }));

  const ownsPrivate = ({ membership, team }: CirclesAllSignal) =>
    membership.role === "owner" && team.visibility === "private";

  const everyoneName = $derived(
    Option.getOrUndefined(
      Array.findFirst(signals, ({ team }) => isEveryoneCircle(team)).pipe(
        Option.map(({ team }) => team.name),
      ),
    ),
  );
  const leavable = $derived(
    Array.filter(signals, (signal) => !(ownsPrivate(signal) || isEveryoneCircle(signal.team))),
  );
  const owned = $derived(Array.filter(signals, ownsPrivate).length);
  const hasPrivate = $derived(Array.some(leavable, ({ team }) => team.visibility === "private"));

  const confirm = () => {
    Array.forEach(leavable, ({ teamId }) => void leave.mutate({ teamId }));

    open = false;
    onLeft?.(leavable.length);
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content>
    <Dialog.Title>{m.circles_all_leave_title({ count: leavable.length })}</Dialog.Title>
    {#if hasPrivate || owned > 0 || everyoneName}
      <Dialog.Description class="flex flex-col gap-1">
        {#if hasPrivate}
          <span>{m.circles_all_leave_private_note()}</span>
        {/if}
        {#if owned > 0}
          <span>{m.circles_all_leave_owner_note({ count: owned })}</span>
        {/if}
        {#if everyoneName}
          <span>{m.circles_all_leave_everyone_note({ name: everyoneName })}</span>
        {/if}
      </Dialog.Description>
    {/if}
    <Dialog.Footer class="mt-4 flex flex-col gap-2 md:flex-row">
      <Button variant="outline" onclick={() => (open = false)}>{m.common_actions_cancel()}</Button>
      <Button variant="destructive" disabled={leavable.length === 0} onclick={confirm}>
        {m.circles_all_bulk_leave()}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
