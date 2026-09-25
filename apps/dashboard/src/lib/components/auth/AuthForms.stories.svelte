<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import AuthStoryFrame from "./AuthStoryFrame.svelte";
  import LoginForm from "./LoginForm.svelte";
  import OTPForm from "./OTPForm.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Auth/Sign in",
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: {
          page: {
            url: new URL("https://app.reintersect.com/auth/otp"),
            state: { email: "alex@example.com" },
          },
        },
      },
    },
  });
</script>

<Story
  name="Email empty"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "Continue with Google" })).toBeVisible();
  }}
>
  <AuthStoryFrame><LoginForm /></AuthStoryFrame>
</Story>

<Story name="Email populated">
  <AuthStoryFrame><LoginForm email="alex@example.com" /></AuthStoryFrame>
</Story>

<Story name="Email on glass">
  <AuthStoryFrame glass><LoginForm /></AuthStoryFrame>
</Story>

<Story
  name="Email validation error"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(canvas.getByRole("textbox", { name: "Email" })).toHaveAttribute("aria-invalid", "true");
  }}
>
  <AuthStoryFrame><LoginForm /></AuthStoryFrame>
</Story>

<Story
  name="Email loading"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(await canvas.findByRole("button", { name: /Working on it/ })).toBeDisabled();
  }}
>
  <AuthStoryFrame pending><LoginForm email="alex@example.com" /></AuthStoryFrame>
</Story>

<Story
  name="Google loading"
  play={async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Continue with Google" });
    await userEvent.click(button);
    await expect(button).toBeDisabled();
  }}
>
  <AuthStoryFrame pending><LoginForm /></AuthStoryFrame>
</Story>

<Story name="Code empty">
  <AuthStoryFrame><OTPForm /></AuthStoryFrame>
</Story>

<Story name="Code on glass">
  <AuthStoryFrame glass><OTPForm /></AuthStoryFrame>
</Story>

<Story
  name="Code partially entered"
  play={async ({ canvasElement }) => {
    await userEvent.type(within(canvasElement).getByRole("textbox"), "123");
  }}
>
  <AuthStoryFrame><OTPForm /></AuthStoryFrame>
</Story>

<Story
  name="Code error"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox"), "123456");
    await expect(await canvas.findByText("Invalid OTP. Please try again.")).toBeVisible();
  }}
>
  <AuthStoryFrame><OTPForm /></AuthStoryFrame>
</Story>

<Story
  name="Code loading"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox"), "123456");
    await expect(await canvas.findByRole("button", { name: /Working on it/ })).toBeDisabled();
  }}
>
  <AuthStoryFrame pending><OTPForm /></AuthStoryFrame>
</Story>
