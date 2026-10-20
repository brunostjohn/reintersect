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
    const toggle = await waitFor(() =>
      body.getByRole("radio", { name: m.sidebar_circles_form_style_posts_label() }),
    );

    await expect(toggle).not.toBeChecked();
    await expect(
      body.getByRole("switch", { name: m.sidebar_circles_form_private_label() }),
    ).not.toBeChecked();
    await expect(body.getByText(m.sidebar_circles_form_private_hint())).toBeVisible();
  };

  const chooseTopicBased = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const toggle = await waitFor(() =>
      body.getByRole("radio", { name: m.sidebar_circles_form_style_posts_label() }),
    );

    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();
    const privateToggle = body.getByRole("switch", {
      name: m.sidebar_circles_form_private_label(),
    });
    await userEvent.click(privateToggle);
    await expect(privateToggle).toBeChecked();
    await expect(body.getByText(m.sidebar_circles_form_private_hint())).toBeVisible();
    await expect(body.getByText(m.sidebar_circles_form_style_posts_hint())).toBeVisible();
  };

  const fillName = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const name = await waitFor(() =>
      body.getByPlaceholderText(m.sidebar_circles_form_name_placeholder()),
    );

    await userEvent.type(name, "Research");
    await waitFor(() => body.getByText(/^Circle URL: \/research-[a-z0-9]{2}$/));
  };

  const submitName = async (context: PlayContext) => {
    await fillName(context);
    const body = within(context.canvasElement.ownerDocument.body);
    const create = body.getByRole("button", { name: m.sidebar_circles_form_create() });

    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
  };

  const offersNoType = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);

    await waitFor(() => body.getByRole("switch", { name: m.sidebar_circles_form_private_label() }));
    await expect(
      body.queryByRole("radiogroup", { name: m.sidebar_circles_form_style_label() }),
    ).toBeNull();
  };
</script>

<Story name="Circle" play={startsOnChat}>
  <CreateCirclePlayground>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="Circle, topic-based chosen" play={chooseTopicBased}>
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

<Story name="Random collision URL" play={fillName}>
  <CreateCirclePlayground>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="Creating" play={submitName}>
  <CreateCirclePlayground outcome="pending">
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="Creation failed, ready to retry" play={submitName}>
  <CreateCirclePlayground outcome="error">
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story
  name="Checking circle URLs"
  play={async (context) => {
  await fillName(context);
  const body = within(context.canvasElement.ownerDocument.body);
  await expect(body.getByRole("button", { name: m.sidebar_circles_form_create() })).toBeDisabled();
}}
>
  <CreateCirclePlayground loading>
    <CreateCircle open />
  </CreateCirclePlayground>
</Story>

<Story name="Header create action">
  <CreateCirclePlayground>
    <CreateCircle showMenuTrigger headerTrigger />
  </CreateCirclePlayground>
</Story>
