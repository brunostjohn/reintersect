<script lang="ts">
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import DataTable from "./dataTable.svelte";

  interface Props {
    state: "loading" | "error" | "empty" | "populated";
  }

  const { state }: Props = $props();

  const member = {
    id: "member-other",
    role: "member",
    user: {
      firstName: "Alexandria",
      lastName: "Montgomery",
      name: "Alexandria Montgomery",
      email: "alexandria.montgomery@example.com",
      image: null,
    },
  };

  setStoryZero(
    (name) => {
      if (name !== "orgs.orgMembers") return { current: undefined, details: COMPLETE };
      if (state === "loading") return { current: undefined, details: UNKNOWN };
      if (state === "error") return { current: undefined, details: ERRORED };
      return { current: state === "empty" ? [] : [member], details: COMPLETE };
    },
    async () => undefined,
  );
</script>

<DataTable />
