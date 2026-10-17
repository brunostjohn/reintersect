<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import MoveAppSourceToGithubDialogStory from "./MoveAppSourceToGithubDialogStory.svelte";
  import { STORY_GITHUB_TARGET_READY, STORY_GITHUB_TARGET_UNAVAILABLE } from "./storyApps";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/Move source to GitHub",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const body = () => within(document.body);

  const submit = async () => {
    await userEvent.click(await body().findByRole("button", { name: m.apps_source_move() }));
  };

  const rename = (name: string) => async () => {
    const field = await body().findByLabelText(m.apps_source_move_name_label());

    await userEvent.clear(field);

    if (name !== "") await userEvent.type(field, name);

    await submit();
  };

  const submitTaken = async () => {
    await submit();
    await expect(await body().findByRole("alert")).toHaveTextContent(
      m.apps_source_move_name_taken({ account: "acme" }),
    );
  };

  const submitPending = async () => {
    await submit();
    await expect(body().getByRole("button", { name: m.apps_source_move() })).toBeDisabled();
  };
</script>

<Story name="Ready">
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_READY} />
</Story>

<Story name="Ready on a phone" globals={PHONE_VIEWPORT}>
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_READY} />
</Story>

<Story name="Checking GitHub">
  <MoveAppSourceToGithubDialogStory githubTarget="loading" />
</Story>

<Story name="Couldn't check GitHub">
  <MoveAppSourceToGithubDialogStory githubTarget="error" />
</Story>

<Story name="Name required" play={rename("")}>
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_READY} />
</Story>

<Story name="Name invalid" play={rename("Release Gate")}>
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_READY} />
</Story>

<Story name="Name taken" play={submitTaken}>
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_READY} outcome="nameTaken" />
</Story>

<Story name="Moving" play={submitPending}>
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_READY} outcome="pending" />
</Story>

<Story name="Install the Repositories app">
  <MoveAppSourceToGithubDialogStory
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.appNotInstalled}
  />
</Story>

<Story name="Approve new permissions">
  <MoveAppSourceToGithubDialogStory
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.missingPermission}
  />
</Story>

<Story name="Repositories app suspended">
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.suspended} />
</Story>

<Story name="Only selected repositories">
  <MoveAppSourceToGithubDialogStory
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.selectedRepositories}
  />
</Story>

<Story name="GitHub not connected">
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notConnected} />
</Story>

<Story name="GitHub not connected, member">
  <MoveAppSourceToGithubDialogStory
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notConnected}
    memberRole="member"
  />
</Story>

<Story name="Personal GitHub account">
  <MoveAppSourceToGithubDialogStory
    githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notOrganization}
  />
</Story>

<Story name="GitHub repositories not set up">
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.notConfigured} />
</Story>

<Story name="GitHub unreachable">
  <MoveAppSourceToGithubDialogStory githubTarget={STORY_GITHUB_TARGET_UNAVAILABLE.unreachable} />
</Story>
