<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Dialog } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CreateCircle from "./CreateCircle.svelte";
  import CreateCirclePlayground from "./CreateCirclePlayground.svelte";
  import TeamsForm from "./TeamsForm.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Create circle",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const typeSimilarName = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const name = await waitFor(() =>
      body.getByPlaceholderText(m.sidebar_circles_form_name_placeholder()),
    );

    await userEvent.type(name, "Reserch");
    await waitFor(() => body.getByRole("link", { name: m.circles_create_similar_action() }));
  };

  const startsOnChat = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const kinds = await waitFor(() =>
      body.getByRole("radiogroup", { name: m.sidebar_circles_form_kind_label() }),
    );
    const radios = within(kinds).getAllByRole("radio");
    const [chat, conversationsOnly] = radios;

    await expect(radios).toHaveLength(2);
    await expect(chat).toHaveTextContent(m.circle_chat_settings_kind_title({ kind: "chat" }));
    await expect(chat).toBeChecked();
    await expect(conversationsOnly).not.toBeChecked();
  };

  const chooseConversationsOnly = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const kinds = await waitFor(() =>
      body.getByRole("radiogroup", { name: m.sidebar_circles_form_kind_label() }),
    );
    const [chat, conversationsOnly] = within(kinds).getAllByRole("radio");

    await expect(conversationsOnly).toHaveTextContent(
      m.circle_chat_settings_kind_title({ kind: "posts" }),
    );
    if (conversationsOnly) await userEvent.click(conversationsOnly);
    await waitFor(() => expect(conversationsOnly).toBeChecked());
    await expect(chat).not.toBeChecked();
  };

  const offersNoType = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);

    await waitFor(() =>
      body.getByRole("radiogroup", { name: m.sidebar_circles_form_visibility_label() }),
    );
    await expect(
      body.queryByRole("radiogroup", { name: m.sidebar_circles_form_kind_label() }),
    ).toBeNull();
  };
</script>

<Story name="Circle" play={startsOnChat}>
  <CreateCirclePlayground>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="Circle, conversations only chosen" play={chooseConversationsOnly}>
  <CreateCirclePlayground>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="Circle on a phone" globals={phoneViewport} play={startsOnChat}>
  <CreateCirclePlayground>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="Circle while circle chat is off" play={offersNoType}>
  <CreateCirclePlayground>
    <Dialog.Root open>
      <Dialog.Content>
        <Dialog.Header>
          <Dialog.Title>{m.sidebar_circles_create_title()}</Dialog.Title>
          <Dialog.Description>{m.sidebar_circles_create_description()}</Dialog.Description>
        </Dialog.Header>
        <TeamsForm />
      </Dialog.Content>
    </Dialog.Root>
  </CreateCirclePlayground>
</Story>

<Story name="External circle" play={offersNoType}>
  <CreateCirclePlayground>
    <CreateCircle open external />
  </CreateCirclePlayground>
</Story>

<Story name="External circle on a phone" globals={phoneViewport}>
  <CreateCirclePlayground>
    <CreateCircle open external />
  </CreateCirclePlayground>
</Story>

<Story name="Suggests an existing circle" play={typeSimilarName}>
  <CreateCirclePlayground>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>
