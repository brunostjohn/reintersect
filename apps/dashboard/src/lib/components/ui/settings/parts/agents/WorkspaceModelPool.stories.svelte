<script module lang="ts">
  import type { StoryPoolProps } from "./WorkspaceModelPoolStoryProvider.svelte";
  import { WORKSPACE_MODEL_ACCOUNT_LIMIT } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { STORY_POOL_VIEWER, storyAccount, storyPoolAccounts, storyShare } from "./storyPool";
  import WorkspaceModelPool from "./WorkspaceModelPool.svelte";
  import WorkspaceModelPoolStoryProvider from "./WorkspaceModelPoolStoryProvider.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace subscriptions",
    parameters: { layout: "fullscreen" },
  });

  const NOW = Date.now();
  const ACCOUNTS = storyPoolAccounts(NOW);
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const MIA_SHARE = storyShare({
    auth: ACCOUNTS.miaMax,
    memberId: "member-mia",
    name: "Mia Chen",
    reservePercent: 25,
  });
  const MY_SHARE = storyShare({
    auth: ACCOUNTS.myMax,
    memberId: STORY_POOL_VIEWER,
    name: "Bruno St John",
    reservePercent: 50,
  });
  const MY_CODEX_SHARE = storyShare({
    auth: ACCOUNTS.myCodex,
    memberId: STORY_POOL_VIEWER,
    name: "Bruno St John",
    reservePercent: 75,
  });

  const POPULATED: StoryPoolProps = {
    accounts: [ACCOUNTS.opsTeam, ACCOUNTS.codexBusiness, ACCOUNTS.lapsedTeam],
    shares: [MIA_SHARE, MY_SHARE],
    personal: [ACCOUNTS.myMax, ACCOUNTS.myCodex],
  };

  const BOTH_PROVIDERS: StoryPoolProps = {
    ...POPULATED,
    shares: [MIA_SHARE, MY_SHARE, MY_CODEX_SHARE],
  };

  const ONE_WORKSPACE_ACCOUNT: StoryPoolProps = { accounts: [ACCOUNTS.opsTeam], shares: [] };

  const ONE_SHARED_ACCOUNT: StoryPoolProps = { accounts: [], shares: [MIA_SHARE] };

  const ONE_LAPSED_ACCOUNT: StoryPoolProps = { accounts: [ACCOUNTS.lapsedTeam], shares: [] };

  const FULL_POOL = Array.from({ length: WORKSPACE_MODEL_ACCOUNT_LIMIT }, (_, index) =>
    storyAccount(NOW, {
      id: `pool_full_${index}`,
      accountEmail: `agents-${index + 1}@acme.com`,
      planType: "team",
    }),
  );

  const expand = async (canvasElement: HTMLElement, provider: string) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: new RegExp(`^${provider}\\s*\\d+ accounts$`),
      }),
    );
  };

  const expandBoth = async (canvasElement: HTMLElement) => {
    await expand(canvasElement, "Claude Code");
    await expand(canvasElement, "OpenAI Codex");
  };

  const openMenu = async (canvasElement: HTMLElement, account: string) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(await page.findByRole("button", { name: `Actions for ${account}` }));
  };

  const removeOpsTeam = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await expand(canvasElement, "Claude Code");
    await openMenu(canvasElement, "ops@acme.com");
    await userEvent.click(await page.findByRole("menuitem", { name: "Remove" }));
  };

  const shareOneOfMine = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(await page.findByRole("button", { name: "Share one of yours" }));
  };

  const changeWhatIKeep = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await expand(canvasElement, "Claude Code");
    await openMenu(canvasElement, "Shared by Bruno St John");
    await userEvent.click(await page.findByRole("menuitem", { name: "Change what I keep" }));
  };

  const addSubscription = async (canvasElement: HTMLElement) => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(await page.findByRole("button", { name: "Add a subscription" }));
    await userEvent.click(
      await page.findByRole("menuitem", { name: /Add another Claude Code account/ }),
    );
  };
</script>

{#snippet pool(props: StoryPoolProps)}
  <WorkspaceModelPoolStoryProvider {...props}>
    <WorkspaceModelPool />
  </WorkspaceModelPoolStoryProvider>
{/snippet}

<Story name="Loading">{@render pool({ accounts: "loading", shares: "loading" })}</Story>

<Story name="Failed to load">{@render pool({ accounts: "error", shares: [] })}</Story>

<Story name="Empty">{@render pool({ personal: [ACCOUNTS.myMax] })}</Story>

<Story name="Populated">{@render pool(POPULATED)}</Story>

<Story name="Member with a share">
  {@render pool({
    ...POPULATED,
    role: "member",
    status: { claudeUsable: true, codexUsable: false },
  })}
</Story>

<Story name="Member, no workspace subscription">
  {@render pool({
    role: "member",
    status: { claudeUsable: false, codexUsable: false },
    personal: [ACCOUNTS.myMax],
  })}
</Story>

<Story name="At the subscription limit">
  {@render pool({ accounts: FULL_POOL, shares: [] })}
</Story>

<Story name="Remove confirmation" play={({ canvasElement }) => removeOpsTeam(canvasElement)}>
  {@render pool(POPULATED)}
</Story>

<Story name="Share one of yours" play={({ canvasElement }) => shareOneOfMine(canvasElement)}>
  {@render pool(POPULATED)}
</Story>

<Story name="Change what I keep" play={({ canvasElement }) => changeWhatIKeep(canvasElement)}>
  {@render pool(POPULATED)}
</Story>

<Story name="Add a subscription" play={({ canvasElement }) => addSubscription(canvasElement)}>
  {@render pool(POPULATED)}
</Story>

<Story name="Populated on a phone" globals={PHONE_VIEWPORT}>{@render pool(POPULATED)}</Story>

<Story name="Both providers expanded" play={({ canvasElement }) => expandBoth(canvasElement)}>
  {@render pool(BOTH_PROVIDERS)}
</Story>

<Story
  name="Both providers expanded on a phone"
  globals={PHONE_VIEWPORT}
  play={({ canvasElement }) => expandBoth(canvasElement)}
>
  {@render pool(BOTH_PROVIDERS)}
</Story>

<Story name="One workspace subscription, dark">
  {@render pool({ ...ONE_WORKSPACE_ACCOUNT, theme: "dark" })}
</Story>

<Story name="One workspace subscription, light">
  {@render pool({ ...ONE_WORKSPACE_ACCOUNT, theme: "light" })}
</Story>

<Story name="One shared subscription, dark">
  {@render pool({ ...ONE_SHARED_ACCOUNT, theme: "dark" })}
</Story>

<Story name="One shared subscription, light">
  {@render pool({ ...ONE_SHARED_ACCOUNT, theme: "light" })}
</Story>

<Story name="One subscription needs reconnecting, dark">
  {@render pool({ ...ONE_LAPSED_ACCOUNT, theme: "dark" })}
</Story>

<Story name="One subscription needs reconnecting, light">
  {@render pool({ ...ONE_LAPSED_ACCOUNT, theme: "light" })}
</Story>

<Story
  name="One subscription menu"
  play={({ canvasElement }) => openMenu(canvasElement, "research@acme.com")}
>
  {@render pool({ ...ONE_LAPSED_ACCOUNT, theme: "dark" })}
</Story>
