<script module lang="ts">
  import { Dialog } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamDialogsPlayground from "./AppStreamDialogsPlayground.svelte";
  import AppStreamSetupPanel from "./AppStreamSetupPanel.svelte";
  import CreateAppStreamDialog from "./CreateAppStreamDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle apps/Create app stream",
    parameters: { layout: "fullscreen" },
  });

  const STREAM_URL =
    "https://api.reintersect.com/hooks/stream-story/3f0d9c7e1a2b4c5d6e7f8091a2b3c4d5";
  const SETUP_DESCRIPTION =
    "Paste this URL where the tool sends webhooks. Anyone with it can post here.";

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Form">
  <AppStreamDialogsPlayground>
    <CreateAppStreamDialog
      open
      slug="engineering"
      circleName="Engineering"
      onOpenChange={() => {}}
    />
  </AppStreamDialogsPlayground>
</Story>

<Story name="Setup">
  <AppStreamDialogsPlayground>
    <Dialog.Root open>
      <Dialog.Content class="max-w-lg">
        <Dialog.Header>
          <Dialog.Title>Deploys is ready</Dialog.Title>
          <Dialog.Description>{SETUP_DESCRIPTION}</Dialog.Description>
        </Dialog.Header>
        <AppStreamSetupPanel url={STREAM_URL} onDone={() => {}} />
      </Dialog.Content>
    </Dialog.Root>
  </AppStreamDialogsPlayground>
</Story>

<Story name="Phone drawer" globals={phoneViewport}>
  <AppStreamDialogsPlayground>
    <CreateAppStreamDialog
      open
      slug="engineering"
      circleName="Engineering"
      onOpenChange={() => {}}
    />
  </AppStreamDialogsPlayground>
</Story>
