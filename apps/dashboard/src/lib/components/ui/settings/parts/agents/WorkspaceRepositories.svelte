<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { codingRepositoriesQueryOptions } from "$lib/components/agents/newConversation/suggestionQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import RepositoriesList from "./RepositoriesList.svelte";

  const auth = useAuthContext();
  const repositoriesQuery = createQuery(() => codingRepositoriesQueryOptions(auth.orgId));
  const workspaceLinksQuery = useZeroQuery(() => queries.integrations.workspaceLinks({}));
  const circleLinksQuery = useZeroQuery(() =>
    queries.integrations.providerCircleLinks({ provider: "Github" }),
  );

  const workspaceLinkedIds = $derived(
    new Set(
      (workspaceLinksQuery.current ?? [])
        .filter((link) => link.provider === "Github")
        .map((link) => link.externalId),
    ),
  );
  const circleLinksByRepository = $derived(
    Array.groupBy(circleLinksQuery.current ?? [], (link) => link.externalId),
  );

  const linkStateFor = (repositoryId: string) => {
    if (workspaceLinkedIds.has(repositoryId)) return "everyone" as const;

    const links = circleLinksByRepository[repositoryId] ?? [];
    const circles = links.flatMap((link) => (link.team === undefined ? [] : [link.team.name]));

    if (circles.length === 0) return "none" as const;

    return { circles };
  };

  const rows = $derived(
    (repositoriesQuery.data?.repositories ?? []).map((repository) => ({
      repositoryId: repository.repositoryId,
      fullName: repository.fullName,
      private: repository.private,
      linked: linkStateFor(repository.repositoryId),
    })),
  );
  const status = $derived.by(() => {
    if (repositoriesQuery.isError || workspaceLinksQuery.error || circleLinksQuery.error) {
      return "failed" as const;
    }

    if (
      repositoriesQuery.isPending ||
      !workspaceLinksQuery.complete ||
      !circleLinksQuery.complete
    ) {
      return "loading" as const;
    }

    return "ready" as const;
  });

  const retry = () => {
    void repositoriesQuery.refetch();
    workspaceLinksQuery.refetch();
    circleLinksQuery.refetch();
  };
</script>

<RepositoriesList {rows} {status} onretry={retry} />
