<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AppGithubTrustDialogStory, {
    STORY_GITHUB_REPOSITORIES,
  } from "./AppGithubTrustDialogStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Developer apps/Trust a repository",
    parameters: { layout: "fullscreen" },
  });

  const body = () => within(document.body);

  const openRepositories = async () => {
    await userEvent.click(await body().findByRole("button", { name: /^Repository/ }));
  };

  const chooseReleaseGate = async () => {
    await openRepositories();
    await userEvent.click(
      await body().findByRole("option", { name: /acme\/release-gate Private/ }),
    );
  };

  const openBranches = async () => {
    await chooseReleaseGate();
    await userEvent.click(await body().findByRole("button", { name: /^Branch/ }));
  };

  const openEnvironments = async () => {
    await chooseReleaseGate();
    await userEvent.click(await body().findByRole("button", { name: /^Environment/ }));
  };

  const searchUnlisted = async () => {
    await openRepositories();
    await userEvent.type(
      await body().findByPlaceholderText("Search repositories"),
      "acme-labs/marketing-site",
    );
  };

  const enterByHand = async () => {
    await openRepositories();
    await userEvent.click(
      await body().findByRole("option", { name: "Enter the repository by hand" }),
    );
    await userEvent.type(await body().findByLabelText("Repository"), "acme-labs/marketing-site");
  };
</script>

<Story name="Connected with repositories" play={openRepositories}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} />
</Story>

<Story name="Repository chosen" play={chooseReleaseGate}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} />
</Story>

<Story name="Branches" play={openBranches}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} />
</Story>

<Story name="Branches loading" play={openBranches}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} scopes="loading" />
</Story>

<Story name="Branches failed" play={openBranches}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} scopes="failed" />
</Story>

<Story name="Environment suggestions" play={openEnvironments}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} />
</Story>

<Story name="Loading">
  <AppGithubTrustDialogStory repositories="loading" />
</Story>

<Story name="Failed to load">
  <AppGithubTrustDialogStory repositories="failed" />
</Story>

<Story name="GitHub not connected">
  <AppGithubTrustDialogStory repositories={{ _tag: "NotConnected", canConnect: true }} />
</Story>

<Story name="GitHub not connected, member">
  <AppGithubTrustDialogStory repositories={{ _tag: "NotConnected", canConnect: false }} />
</Story>

<Story name="No repositories">
  <AppGithubTrustDialogStory
    repositories={{
      _tag: "Connected",
      accessUrl: "https://github.com/apps/reintersect/installations/new",
      repositories: [],
    }}
  />
</Story>

<Story name="Repository not listed" play={searchUnlisted}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} />
</Story>

<Story name="Entered by hand" play={enterByHand}>
  <AppGithubTrustDialogStory repositories={STORY_GITHUB_REPOSITORIES} />
</Story>
