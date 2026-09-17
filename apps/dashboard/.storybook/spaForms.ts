import type { SubmitFunction } from "@sveltejs/kit";

export const applyAction = async () => undefined;
export const deserialize = () => {
  throw new Error("Storybook SPA forms do not deserialize server action responses.");
};

export const enhance = (form: HTMLFormElement, submit: SubmitFunction) => {
  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();

    const controller = new AbortController();
    await submit({
      action: new URL(form.action),
      cancel: () => controller.abort(),
      controller,
      formData: new FormData(form, event.submitter),
      formElement: form,
      submitter: event.submitter,
    });

    if (!controller.signal.aborted) {
      throw new Error("Storybook form submissions must use client-side SPA handling.");
    }
  };

  form.addEventListener("submit", handleSubmit);

  return { destroy: () => form.removeEventListener("submit", handleSubmit) };
};
