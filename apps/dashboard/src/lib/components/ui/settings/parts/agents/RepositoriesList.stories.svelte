<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RepositoriesList from "./RepositoriesList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Repositories",
    parameters: { layout: "fullscreen" },
  });

  type ListProps = ComponentProps<typeof RepositoriesList>;

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";

  const MIXED = [
    {
      repositoryId: "1",
      fullName: "reintersect/dashboard",
      private: true,
      linked: "everyone" as const,
    },
    {
      repositoryId: "2",
      fullName: "reintersect/backend",
      private: true,
      linked: { circles: ["Platform", "Design systems"] },
    },
    {
      repositoryId: "3",
      fullName: "reintersect/sdk",
      private: false,
      linked: { circles: ["Platform"] },
    },
    {
      repositoryId: "4",
      fullName: "reintersect/landing",
      private: false,
      linked: "none" as const,
    },
  ];

  const MANY = [
    ...MIXED,
    { repositoryId: "5", fullName: "reintersect/docs", private: false, linked: "none" as const },
    { repositoryId: "6", fullName: "reintersect/mobile", private: true, linked: "none" as const },
    { repositoryId: "7", fullName: "reintersect/desktop", private: true, linked: "none" as const },
    { repositoryId: "8", fullName: "reintersect/infra", private: true, linked: "none" as const },
    { repositoryId: "9", fullName: "reintersect/evals", private: true, linked: "none" as const },
    { repositoryId: "10", fullName: "reintersect/design", private: false, linked: "none" as const },
  ];
</script>

{#snippet list(rows: ListProps["rows"], status: ListProps["status"])}
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoriesList {rows} {status} onretry={() => undefined} />
    </div>
  </div>
{/snippet}

<Story name="Loading">{@render list([], "loading")}</Story>

<Story name="Failed to load">{@render list([], "failed")}</Story>

<Story name="No repositories">{@render list([], "ready")}</Story>

<Story name="Mixed links">{@render list(MIXED, "ready")}</Story>

<Story name="Many repositories">{@render list(MANY, "ready")}</Story>
