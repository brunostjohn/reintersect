<script lang="ts">
  import { boot, shutdown, update, Intercom } from "@intercom/messenger-js-sdk";
  import { onMount } from "svelte";
  import { PUBLIC_INTERCOM_APP_ID } from "$env/static/public";
  import { useSession } from "$lib/hooks";
  import { eden } from "$lib/backendClient";

  const session = useSession();
  const orgsQuery = eden.organisations.get.createQuery();
  const activeOrg = $derived($orgsQuery.data?.find?.(({ active }) => active));
  const intercomQuery = eden.member.intercom.get.createQuery();

  onMount(() => {
    Intercom({
      app_id: PUBLIC_INTERCOM_APP_ID,
      hide_default_launcher: true,
    });

    boot({
      app_id: PUBLIC_INTERCOM_APP_ID,
      hide_default_launcher: true,
    });

    return () => shutdown();
  });

  type UserArgs = Parameters<typeof update>[0];
  const intercomUser = $derived<UserArgs | undefined>(
    $session.data && $intercomQuery.data
      ? {
          user_id: $session.data.user.id,
          email: $session.data.user.email,
          name: `${$session.data.user.firstName} ${$session.data.user.lastName}`,

          created_at: $session.data.user.createdAt.getTime(),

          session_duration: 86400000,

          intercom_user_jwt: $intercomQuery.data.token,
          company: {
            company_id: activeOrg?.id,
            name: activeOrg?.name,

            created_at: activeOrg?.createdAt.getTime(),
          },
        }
      : undefined
  );
  $effect(() => {
    if (intercomUser && $intercomQuery.data?.token)
      try {
        update(intercomUser);
      } catch (e) {
        console.error(e);
      }
  });
</script>
