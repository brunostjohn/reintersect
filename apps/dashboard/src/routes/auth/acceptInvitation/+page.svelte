<script lang="ts">
  import type { PageProps } from "./$types";
  import { LoginForm } from "$lib/components/auth";
  import { SetupScreenShell } from "$lib/components/ui";

  const { data }: PageProps = $props();
</script>

<SetupScreenShell>
  <LoginForm
    overrideTitle="It's good to meet you."
    overrideDescription="To accept the invitation, create an account."
    inviteId={data.id}
  />
</SetupScreenShell>
