<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { onMount, untrack } from "svelte";
  import { provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import GuestDoorway from "$lib/components/calls/guest/GuestDoorway.svelte";
  import { provideGuestRichContent } from "$lib/components/calls/guest/guestCustomEmojiAdapter.svelte";
  import { guestEnterMessage } from "$lib/components/calls/guest/guestEnterMessage";
  import { GuestRouteController } from "$lib/components/calls/guestRoute.svelte";
  import JoinTransition from "$lib/components/calls/route/JoinTransition.svelte";
  import CallStage from "$lib/components/calls/stage/CallStage.svelte";
  import { useTitle } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";

  const { data }: PageProps = $props();

  const controller = untrack(
    () => new GuestRouteController({ shareToken: data.shareToken, inviteToken: data.inviteToken }),
  );
  const { session } = controller;

  provideGuestRichContent(() => session.room?.chat ?? []);
  provideCallNoun(() => "meeting");

  const view = $derived(controller.view);
  const meta = $derived(controller.meta);
  const people = $derived(
    controller.present.map((person) => ({
      ...person,
      memberId: null,
      image: wrapApollo(person.image) ?? null,
    })),
  );
  const enterError = $derived(
    controller.guest?.error === "enter" ? guestEnterMessage(controller.guest.enterFailure) : null,
  );

  const guardUnload = (event: BeforeUnloadEvent) => {
    if (session.live) event.preventDefault();
  };

  useTitle((titleStore) => {
    if (meta) {
      titleStore.title = m.calls_stage_guest_page_title({
        title: controller.callTitle ?? meta.conversationTitle,
      });
    }
  });

  onMount(() => {
    void controller.load();

    return () => controller.destroy();
  });
</script>

<svelte:window onbeforeunload={guardUnload} onpagehide={() => void controller.leave("unload")} />

{#if view.kind === "invalid"}
  <div class="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
    <p class="text-sm font-medium">{m.calls_stage_guest_link_invalid_title()}</p>
    <p class="text-sm text-muted-foreground">{m.calls_stage_guest_link_invalid_description()}</p>
  </div>
{:else if meta && (view.kind === "doorway" || view.kind === "call")}
  <JoinTransition
    live={view.kind === "call" && session.room !== null}
    onStage={session.releasePreview}
  >
    {#snippet doorway()}
      <GuestDoorway
        status={view.kind === "doorway" ? view.status : "joining"}
        {meta}
        callTitle={controller.callTitle}
        {people}
        presentCount={controller.presentCount}
        media={{
          choice: session.preview.choice,
          devices: session.preview.devices,
          stream: session.preview.stream,
          speakerSelect: session.speakerSelect,
          permissionDenied: session.preview.permissionDenied,
        }}
        scheduledFor={controller.scheduledFor}
        waitingSince={controller.waitingSince}
        details={controller.details}
        error={enterError}
        joinFailed={controller.joinFailed}
        onMediaChange={(choice) => void session.preview.update(choice)}
        onJoin={(details) => void controller.join(details)}
        onLeaveLobby={controller.leaveLobby}
      />
    {/snippet}

    {#snippet stage()}
      {#if session.room}
        <CallStage
          room={session.room}
          {meta}
          viewer="guest"
          canEnd={false}
          bind:panelOpen={() => session.panelOpen, session.setPanelOpen}
          bind:panelTab={() => session.panelTab, session.setPanelTab}
          onLeave={() => void controller.leaveCall()}
          onEnd={() => undefined}
          onRejoin={() => void controller.rejoin()}
          onShortcut={session.onShortcut}
          liveEnabled={true}
          onRewindOpened={session.trackRewindOpened}
          onCaptionsToggled={session.trackCaptionsToggled}
        />
      {/if}
    {/snippet}
  </JoinTransition>
{:else if view.kind === "left"}
  <div class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
    <p class="text-sm text-muted-foreground">{m.calls_stage_guest_left()}</p>
    <Button variant="outline" size="sm" onclick={() => void controller.rejoin()}>
      {m.calls_stage_rejoin()}
    </Button>
  </div>
{/if}
