<script lang="ts">
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import AppStartupProvider from "./AppStartupProvider.svelte";

  type Scenario = "cached" | "loading" | "empty" | "populated" | "error";

  interface Props {
    scenario?: Scenario;
  }

  const { scenario = "cached" }: Props = $props();

  const IDENTITY = {
    id: "member-story",
    organizationId: "organization-story",
    role: "owner",
  };
  const ORGANIZATION = { id: "organization-story", name: "Reintersect" };
  const CIRCLE = {
    id: "circle-story",
    slug: "general",
    name: "General",
    emoji: "💬",
  };
  const PERSON = { user: { firstName: "Mira", lastName: "Chen" } };

  const rowsFor = (queryName: string | undefined) => {
    if (scenario === "loading") return undefined;
    if (queryName === "people.meMember") return IDENTITY;
    if (queryName === "orgs.current") return ORGANIZATION;
    if (queryName === "circles.myCircles")
      return scenario === "cached" || scenario === "populated" ? [{ team: CIRCLE }] : [];
    if (queryName === "people.myPeople") return scenario === "populated" ? [PERSON] : [];
    if (queryName === "favourites.mine") return [];

    return [];
  };

  const detailsFor = (queryName: string | undefined) => {
    if (scenario === "error") return ERRORED;
    if (scenario === "loading" || scenario === "cached") return UNKNOWN;
    if (
      queryName === "people.meMember" ||
      queryName === "orgs.current" ||
      queryName === "circles.myCircles" ||
      queryName === "people.myPeople" ||
      queryName === "favourites.mine"
    ) {
      return COMPLETE;
    }

    return UNKNOWN;
  };

  setStoryZero((queryName) => ({ current: rowsFor(queryName), details: detailsFor(queryName) }));
</script>

<AppStartupProvider>
  <main class="bg-background text-foreground min-h-screen p-8">
    <h1 class="text-xl font-semibold">Application shell</h1>
    <p class="text-muted-foreground mt-2">Startup state: {scenario}</p>
  </main>
</AppStartupProvider>
