<script module lang="ts">
  import type { StoryThreadRefusal } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { STORY_COMPOSE_LIMIT } from "@reintersect/zero/mutations";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, waitFor, within } from "storybook/test";
  import StoriesPlayground from "$lib/components/stories/StoriesPlayground.svelte";
  import FindThreadForm from "./FindThreadForm.svelte";
  import NewStoryMenu from "./NewStoryMenu.svelte";
  import { COMPOSE_PROMPT, COMPOSE_SHORT_PROMPT } from "./storyComposeFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Find a thread/New story menu",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  interface PromptOptions {
    readonly prompt?: string;
    readonly refusal?: StoryThreadRefusal | null;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const oncreate = fn();

  const onsubmit = fn();

  const trigger = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-stories-new]");

      if (found === null) throw new Error("Missing the New story button");

      return found;
    });

  const opensTheMenu = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(await trigger(canvasElement));

    const body = within(canvasElement.ownerDocument.body);

    await expect(await body.findByRole("menuitem", { name: m.stories_new() })).toBeVisible();
    await expect(
      await body.findByRole("menuitem", { name: m.stories_thread_find() }),
    ).toBeVisible();
  };

  const opensFindAThread = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(await trigger(canvasElement));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.stories_thread_find(),
      }),
    );
    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.activeElement?.hasAttribute("data-find-thread-prompt"),
      ).toBe(true),
    );
  };

  const keepsFindDisabled = async ({ canvasElement }: PlayContext) => {
    const submit = within(canvasElement).getByRole("button", { name: m.stories_thread_submit() });

    await expect(submit).toBeDisabled();
    await userEvent.type(
      within(canvasElement).getByRole("textbox", { name: m.stories_thread_prompt_label() }),
      COMPOSE_SHORT_PROMPT,
    );
    await expect(submit).toBeDisabled();
  };

  const submitsWithTheShortcut = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("button", { name: m.stories_thread_submit() })).toBeEnabled();
    await userEvent.click(canvas.getByRole("textbox", { name: m.stories_thread_prompt_label() }));
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    await expect(onsubmit).toHaveBeenCalledWith(COMPOSE_PROMPT);
  };

  const showsTheLimit = async ({ canvasElement }: PlayContext) => {
    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(
      m.stories_thread_limit({ count: STORY_COMPOSE_LIMIT }),
    );
  };
</script>

{#snippet header()}
  <StoriesPlayground rows={[]}>
    <div class="@container/stories-head flex justify-end p-8">
      <NewStoryMenu creating={false} {oncreate} />
    </div>
  </StoriesPlayground>
{/snippet}

{#snippet promptSurface({ prompt = "", refusal = null }: PromptOptions)}
  <StoriesPlayground rows={[]}>
    <div class="flex justify-end p-8">
      <div class={cn(COMPACT_MENU_CONTENT_CLASS, "w-80 p-2")}>
        <FindThreadForm {prompt} {refusal} {onsubmit} />
      </div>
    </div>
  </StoriesPlayground>
{/snippet}

<Story name="Menu, closed"> {@render header()} </Story>

<Story name="Menu, open" play={opensTheMenu}> {@render header()} </Story>

<Story name="Menu, open, light" parameters={LIGHT} play={opensTheMenu}> {@render header()} </Story>

<Story name="Find a thread opens the prompt" play={opensFindAThread}> {@render header()} </Story>

<Story name="Menu, phone" globals={PHONE}> {@render header()} </Story>

<Story name="Prompt, empty" play={keepsFindDisabled}> {@render promptSurface({})} </Story>

<Story name="Prompt, typing" play={submitsWithTheShortcut}>
  {@render promptSurface({ prompt: COMPOSE_PROMPT })}
</Story>

<Story name="Prompt, limit reached" play={showsTheLimit}>
  {@render promptSurface({ prompt: COMPOSE_PROMPT, refusal: "limit" })}
</Story>

<Story name="Prompt, couldn't start">
  {@render promptSurface({ prompt: COMPOSE_PROMPT, refusal: "failed" })}
</Story>

<Story name="Prompt, limit reached, light" parameters={LIGHT}>
  {@render promptSurface({ prompt: COMPOSE_PROMPT, refusal: "limit" })}
</Story>
