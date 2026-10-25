<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import RoomRecorder from "./RoomRecorder.svelte";
  import RoomRecorderPlayground from "./RoomRecorderPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const MEETING_TITLE = "Acme pilot pricing";

  const titleButton = (canvasElement: HTMLElement, title: string) =>
    within(canvasElement).findByRole("button", {
      name: (name) => name.startsWith(title) && name.endsWith(m.calls_room_rename()),
    });

  const renameMeeting = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await titleButton(canvasElement, m.calls_room_untitled()));

    const input = await canvas.findByRole("textbox", { name: m.circle_chat_machine_title_label() });

    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.clear(input);
    await userEvent.type(input, `${MEETING_TITLE}{Enter}`);

    const renamed = await titleButton(canvasElement, MEETING_TITLE);

    await waitFor(() => expect(renamed).toHaveFocus());
  };

  const readOnlyTitle = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(MEETING_TITLE)).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: new RegExp(m.calls_room_rename()) }),
    ).toBeNull();
  };

  const LISTENER_WAIT = { timeout: 5000 };

  const listensWithoutFlash = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.calls_room_starting())).toBeVisible();
    await expect(
      await canvas.findByText(m.calls_room_listening(), {}, LISTENER_WAIT),
    ).toBeVisible();
    await expect(canvas.queryByText(m.calls_room_paused())).toBeNull();
    await expect(canvas.queryByText(m.calls_room_not_listening())).toBeNull();
  };

  const pausesAfterListening = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(
      await within(canvasElement).findByText(m.calls_room_paused(), {}, LISTENER_WAIT),
    ).toBeVisible();
  };

  const offersRetry = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.calls_room_not_listening())).toBeVisible();
    await expect(canvas.getByRole("button", { name: m.common_actions_try_again() })).toBeVisible();
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Room recorder",
    component: RoomRecorder,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Starting, nothing confirmed yet">
  <RoomRecorderPlayground mode="starting" />
</Story>

<Story asChild name="Starting, then listening" play={listensWithoutFlash}>
  <RoomRecorderPlayground mode="startingThenListening" />
</Story>

<Story asChild name="Listening before the first words">
  <RoomRecorderPlayground mode="listening" />
</Story>

<Story asChild name="Not listening yet" play={offersRetry}>
  <RoomRecorderPlayground mode="notListening" />
</Story>

<Story asChild name="Paused before the first words" play={pausesAfterListening}>
  <RoomRecorderPlayground mode="pausedBeforeWords" />
</Story>

<Story asChild name="Paused after listening" play={pausesAfterListening}>
  <RoomRecorderPlayground mode="paused" />
</Story>

<Story asChild name="Phone, starting" globals={PHONE}>
  <RoomRecorderPlayground mode="starting" width={390} />
</Story>

<Story asChild name="Phone, not listening yet" globals={PHONE}>
  <RoomRecorderPlayground mode="notListening" width={390} />
</Story>

<Story asChild name="Live with topics, items and context">
  <RoomRecorderPlayground mode="live" />
</Story>

<Story asChild name="Live, context folded under 1024px">
  <RoomRecorderPlayground mode="live" width={900} />
</Story>

<Story asChild name="Live, context still loading">
  <RoomRecorderPlayground mode="contextLoading" />
</Story>

<Story asChild name="Captions on"><RoomRecorderPlayground mode="captions" /></Story>

<Story asChild name="Unknown voices"><RoomRecorderPlayground mode="unknownVoices" /></Story>

<Story asChild name="Might be Sam"><RoomRecorderPlayground mode="suggestions" /></Story>

<Story asChild name="Probably Fabia, guessed voice with captions">
  <RoomRecorderPlayground mode="probable" />
</Story>

<Story asChild name="Probably Fabia, then confirmed">
  <RoomRecorderPlayground mode="probableConfirmed" />
</Story>

<Story asChild name="Phone, probably Fabia" globals={PHONE}>
  <RoomRecorderPlayground mode="probable" width={390} />
</Story>

<Story asChild name="Can't tell voices apart">
  <RoomRecorderPlayground mode="voicesUnavailable" />
</Story>

<Story asChild name="Microphone blocked"><RoomRecorderPlayground mode="micBlocked" /></Story>

<Story asChild name="Meeting ended"><RoomRecorderPlayground mode="ended" /></Story>

<Story asChild name="Off the record"><RoomRecorderPlayground mode="offRecord" /></Story>

<Story asChild name="Phone" globals={PHONE}>
  <RoomRecorderPlayground mode="live" width={390} />
</Story>

<Story asChild name="Phone, listening" globals={PHONE}>
  <RoomRecorderPlayground mode="listening" width={390} />
</Story>

<Story asChild name="Untitled meeting"><RoomRecorderPlayground mode="live" title="" /></Story>

<Story asChild name="Named meeting"><RoomRecorderPlayground mode="live" /></Story>

<Story asChild name="Renaming the meeting" play={renameMeeting}>
  <RoomRecorderPlayground mode="live" title="" />
</Story>

<Story asChild name="Phone, named meeting" globals={PHONE}>
  <RoomRecorderPlayground
    mode="live"
    width={390}
    title="Acme pilot pricing and the seat floor for the enterprise plan"
  />
</Story>

<Story asChild name="Read only title" play={readOnlyTitle}>
  <RoomRecorderPlayground mode="live" readOnly />
</Story>
