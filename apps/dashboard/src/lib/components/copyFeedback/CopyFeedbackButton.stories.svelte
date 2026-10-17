<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CopyFeedbackButton from "./CopyFeedbackButton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Copy feedback/Copy button",
  });

  const resolves = () => Promise.resolve();

  const rejects = () => Promise.reject(new Error("Clipboard blocked"));

  const never = () => new Promise<void>(() => undefined);

  const press =
    (expected: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);

      await userEvent.click(canvas.getByRole("button", { name: m.common_actions_copy_link() }));
      await expect(await canvas.findByText(expected, { exact: true })).toBeInTheDocument();
    };

  const pressAndWait = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: m.common_actions_copy_link() });

    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute("aria-busy", "true"));
  };
</script>

<Story asChild name="Idle">
  <div class="flex gap-3 p-6">
    <CopyFeedbackButton
      variant="outline"
      size="sm"
      label={m.common_actions_copy_link()}
      errorToast={m.common_feedback_couldnt_copy_link()}
      copy={resolves}
    >
      {m.common_actions_copy_link()}
    </CopyFeedbackButton>
    <CopyFeedbackButton
      class="bg-brand-600 text-white hover:bg-brand-700"
      iconTone="inherit"
      label={m.settings_circle_apps_copy_url()}
      errorToast={m.settings_circle_apps_copy_url_failed()}
      copy={resolves}
    >
      {m.settings_circle_apps_copy_url()}
    </CopyFeedbackButton>
  </div>
</Story>

<Story asChild name="Copied" play={press(m.common_status_copied())}>
  <div class="p-6">
    <CopyFeedbackButton
      variant="outline"
      size="sm"
      label={m.common_actions_copy_link()}
      errorToast={m.common_feedback_couldnt_copy_link()}
      copy={resolves}
    >
      {m.common_actions_copy_link()}
    </CopyFeedbackButton>
  </div>
</Story>

<Story asChild name="Copy failed" play={press(m.common_feedback_copy_failed_try_again())}>
  <div class="p-6">
    <CopyFeedbackButton
      variant="outline"
      size="sm"
      label={m.common_actions_copy_link()}
      errorToast={m.common_feedback_couldnt_copy_link()}
      copy={rejects}
    >
      {m.common_actions_copy_link()}
    </CopyFeedbackButton>
  </div>
</Story>

<Story asChild name="Copying" play={pressAndWait}>
  <div class="p-6">
    <CopyFeedbackButton
      variant="outline"
      size="sm"
      label={m.common_actions_copy_link()}
      errorToast={m.common_feedback_couldnt_copy_link()}
      copy={never}
    >
      {m.common_actions_copy_link()}
    </CopyFeedbackButton>
  </div>
</Story>
