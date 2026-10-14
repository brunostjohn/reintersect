<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleSettingsSkeleton from "$lib/components/ui/settings/parts/circle/CircleSettingsSkeleton.svelte";
  import SettingsPlayground from "./SettingsPlayground.svelte";
  import { STORY_LONG_STATUS_LABEL } from "./settingsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Settings",
    component: SettingsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const overlays = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const settlesVisible = async (find: () => Promise<HTMLElement>) => {
    const element = await find();

    await waitFor(() => expect(element).toBeVisible());
  };

  const clickButton = async (canvasElement: HTMLElement, name: string | RegExp) => {
    const [button] = await within(canvasElement).findAllByRole("button", { name });

    await userEvent.click(button);
  };

  const iconPickerOpens =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      await clickButton(canvasElement, `Change the icon for ${label}`);
      await settlesVisible(() =>
        overlays(canvasElement).findByRole("radiogroup", { name: "Status icons" }),
      );
    };

  const openStatusIconPicker = iconPickerOpens("In review");

  const openProposalIconPicker = iconPickerOpens("Blocked on design");

  const confirmRemove = async ({ canvasElement }: PlayContext) => {
    await clickButton(canvasElement, "Remove Shipping");
    await settlesVisible(() => overlays(canvasElement).findByRole("alertdialog"));
  };

  const acceptFails = async ({ canvasElement }: PlayContext) => {
    await clickButton(canvasElement, "Add");
    await settlesVisible(() =>
      overlays(canvasElement).findByText("Couldn't add that status. Try again."),
    );
  };

  const confirmKindSwitch = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("radio", { name: /^Conversations only/ }),
    );
    await settlesVisible(() => overlays(canvasElement).findByRole("alertdialog"));
  };

  const lockedTo =
    (locked: "chat" | "posts", blocked: RegExp) =>
    async ({ canvasElement }: PlayContext) => {
      const canvas = within(canvasElement);

      await expect(await canvas.findByRole("radio", { name: blocked })).toBeDisabled();
      await expect(
        canvas.getByText(m.circle_chat_settings_kind_locked({ kind: locked })),
      ).toBeVisible();
    };

  const chatStaysUnavailable = lockedTo("posts", /^Chat/);

  const conversationsStayUnavailable = lockedTo("chat", /^Conversations only/);

  const newStatusName = (canvasElement: HTMLElement) =>
    within(canvasElement).findByRole("textbox", { name: "New status name" });

  const openNewStatus = async ({ canvasElement }: PlayContext) => {
    await clickButton(canvasElement, "New status in Doing");
    await settlesVisible(() => newStatusName(canvasElement));
  };

  const typeNewStatus = async (canvasElement: HTMLElement, label: string) => {
    await openNewStatus({ canvasElement });
    await userEvent.type(await newStatusName(canvasElement), label);
  };

  const newStatusLong = async ({ canvasElement }: PlayContext) => {
    const name = "Waiting on the design review from the brand team";

    await typeNewStatus(canvasElement, name);
    await expect(await newStatusName(canvasElement)).toHaveValue(name);
    await expect(
      within(canvasElement).getByRole("button", { name: m.common_actions_save() }),
    ).toBeEnabled();
  };

  const newStatusTaken =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      await typeNewStatus(canvasElement, label);
      await settlesVisible(() =>
        within(canvasElement).findByText(m.circle_chat_settings_status_new_taken({ label })),
      );
    };

  const newStatusShortTaken = newStatusTaken("in review");

  const newStatusLongTaken = newStatusTaken(STORY_LONG_STATUS_LABEL);

  const newStatusCreated = async ({ canvasElement }: PlayContext) => {
    await typeNewStatus(canvasElement, "Ready to ship");
    await userEvent.keyboard("{Enter}");
    await settlesVisible(() => within(canvasElement).findByDisplayValue("Ready to ship"));
  };

  const notificationFails = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(await within(canvasElement).findByRole("radio", { name: /^Everything/ }));
    await settlesVisible(() =>
      overlays(canvasElement).findByText(
        "Couldn't change your notifications for this circle. Try again.",
      ),
    );
  };
</script>

<Story name="Statuses, admin with suggestions, dark" args={{ theme: "dark" }} />

<Story name="Statuses, admin with suggestions, light" args={{ theme: "light" }} />

<Story name="Statuses, member, dark" args={{ theme: "dark", role: "member" }} />

<Story name="Statuses, member, light" args={{ theme: "light", role: "member" }} />

<Story name="Statuses, no suggestions" args={{ theme: "dark", fixture: "populated" }} />

<Story name="Statuses, long names, dark" args={{ theme: "dark", fixture: "long" }} />

<Story name="Statuses, long names, light" args={{ theme: "light", fixture: "long" }} />

<Story
  name="Statuses, long names, phone"
  args={{ theme: "dark", fixture: "long" }}
  globals={PHONE}
/>

<Story name="Statuses, none of its own" args={{ theme: "dark", fixture: "none" }} />

<Story name="Statuses, none of its own, light" args={{ theme: "light", fixture: "none" }} />

<Story name="Statuses, icon picker open" args={{ theme: "dark" }} play={openStatusIconPicker} />

<Story
  name="Statuses, icon picker open, light"
  args={{ theme: "light" }}
  play={openStatusIconPicker}
/>

<Story
  name="Statuses, picking an icon for a suggestion"
  args={{ theme: "dark" }}
  play={openProposalIconPicker}
/>

<Story name="Statuses, remove confirm" args={{ theme: "dark" }} play={confirmRemove} />

<Story name="Statuses, adding fails" args={{ theme: "dark", failing: true }} play={acceptFails} />

<Story name="New status, empty phases, dark" args={{ theme: "dark", fixture: "none" }} />

<Story name="New status, empty phases, light" args={{ theme: "light", fixture: "none" }} />

<Story
  name="New status, empty phases, phone"
  args={{ theme: "dark", fixture: "none" }}
  globals={PHONE}
/>

<Story
  name="New status, editor open, dark"
  args={{ theme: "dark", fixture: "populated" }}
  play={openNewStatus}
/>

<Story
  name="New status, editor open, light"
  args={{ theme: "light", fixture: "populated" }}
  play={openNewStatus}
/>

<Story
  name="New status, editor open, phone"
  args={{ theme: "dark", fixture: "populated" }}
  globals={PHONE}
  play={openNewStatus}
/>

<Story
  name="New status, long name typed, dark"
  args={{ theme: "dark", fixture: "populated" }}
  play={newStatusLong}
/>

<Story
  name="New status, long name typed, light"
  args={{ theme: "light", fixture: "populated" }}
  play={newStatusLong}
/>

<Story
  name="New status, long name typed, phone"
  args={{ theme: "dark", fixture: "populated" }}
  globals={PHONE}
  play={newStatusLong}
/>

<Story
  name="New status, name already used, dark"
  args={{ theme: "dark", fixture: "populated" }}
  play={newStatusShortTaken}
/>

<Story
  name="New status, long name already used, dark"
  args={{ theme: "dark", fixture: "long" }}
  play={newStatusLongTaken}
/>

<Story
  name="New status, long name already used, phone"
  args={{ theme: "dark", fixture: "long" }}
  globals={PHONE}
  play={newStatusLongTaken}
/>

<Story
  name="New status, after creating, dark"
  args={{ theme: "dark", fixture: "populated" }}
  play={newStatusCreated}
/>

<Story
  name="New status, after creating, light"
  args={{ theme: "light", fixture: "populated" }}
  play={newStatusCreated}
/>

<Story
  name="New status, after creating, phone"
  args={{ theme: "dark", fixture: "populated" }}
  globals={PHONE}
  play={newStatusCreated}
/>

<Story
  name="New status, read-only circle"
  args={{ theme: "dark", fixture: "populated", readOnly: true }}
/>

<Story name="Statuses, loading" args={{ theme: "dark", fixture: "loading" }} />

<Story name="Statuses, error" args={{ theme: "dark", fixture: "error" }} />

<Story name="Statuses, page loading" asChild>
  <div class="dark min-h-screen bg-background text-foreground">
    <CircleSettingsSkeleton variant="statuses" />
  </div>
</Story>

<Story name="Statuses, phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Statuses, phone, light" args={{ theme: "light" }} globals={PHONE} />

<Story name="Statuses, phone, member" args={{ theme: "dark", role: "member" }} globals={PHONE} />

<Story
  name="Statuses, phone, icon picker open"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={openStatusIconPicker}
/>

<Story name="Circle kind, chat, dark" args={{ scene: "kind", theme: "dark" }} />

<Story
  name="Circle kind, conversations only, light"
  args={{ scene: "kind", theme: "light", kind: "posts" }}
/>

<Story
  name="Circle kind, switch confirm"
  args={{ scene: "kind", theme: "dark" }}
  play={confirmKindSwitch}
/>

<Story
  name="Circle kind, switch confirm, light"
  args={{ scene: "kind", theme: "light" }}
  play={confirmKindSwitch}
/>

<Story name="Circle kind, phone" args={{ scene: "kind", theme: "dark" }} globals={PHONE} />

<Story
  name="Circle kind, connected to a Discord forum"
  args={{ scene: "kind", theme: "dark", kind: "posts", connection: "forum" }}
  play={chatStaysUnavailable}
/>

<Story
  name="Circle kind, connected to a Discord forum, light"
  args={{ scene: "kind", theme: "light", kind: "posts", connection: "forum" }}
/>

<Story
  name="Circle kind, connected to a Discord forum, phone"
  args={{ scene: "kind", theme: "dark", kind: "posts", connection: "forum" }}
  globals={PHONE}
/>

<Story
  name="Circle kind, connected to a Slack channel"
  args={{ scene: "kind", theme: "dark", connection: "slack" }}
  play={conversationsStayUnavailable}
/>

<Story
  name="Circle kind, connected to a Slack channel, light"
  args={{ scene: "kind", theme: "light", connection: "slack" }}
/>

<Story
  name="Circle kind, connected to a Slack channel, phone"
  args={{ scene: "kind", theme: "dark", connection: "slack" }}
  globals={PHONE}
/>

<Story
  name="Circle kind, connection ended, both kinds open"
  args={{ scene: "kind", theme: "dark" }}
  play={confirmKindSwitch}
/>

<Story name="Notifications, dark" args={{ scene: "notifications", theme: "dark" }} />

<Story
  name="Notifications, light, mentions only"
  args={{ scene: "notifications", theme: "light", mode: "mentions" }}
/>

<Story
  name="Notifications, phone"
  args={{ scene: "notifications", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Notifications, save fails"
  args={{ scene: "notifications", theme: "dark", failing: true }}
  play={notificationFails}
/>
