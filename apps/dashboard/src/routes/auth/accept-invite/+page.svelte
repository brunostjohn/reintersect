<script lang="ts">
  import type { PageProps } from "./$types";
  import { LoginForm } from "$lib/components/auth";

  const { data }: PageProps = $props();
</script>

<LoginForm
  overrideDescription="To accept the invitation, create an account or sign in."
  inviteId={data.id}
  email={data.email}
/>
