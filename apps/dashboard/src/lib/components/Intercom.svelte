<script lang="ts">
  import { boot, shutdown, update, Intercom } from "@intercom/messenger-js-sdk";
  import { onMount } from "svelte";
  import { PUBLIC_INTERCOM_APP_ID } from "$env/static/public";
  import { useSession } from "$lib/hooks";
  import { eden } from "$lib/backendClient";

  const session = useSession();
  const orgsQuery = eden.organisations.get.createQuery();
  const activeOrg = $derived($orgsQuery.data?.find(({ active }) => active));
  const intercomQuery = eden.member.intercom.get.createQuery();

  onMount(() => {
    Intercom({
      // eslint-disable-next-line camelcase
      app_id: PUBLIC_INTERCOM_APP_ID,
      // eslint-disable-next-line camelcase
      hide_default_launcher: true,
    });

    boot({
      // eslint-disable-next-line camelcase
      app_id: PUBLIC_INTERCOM_APP_ID,
      // eslint-disable-next-line camelcase
      hide_default_launcher: true,
    });

    return () => shutdown();
  });

  type UserArgs = Parameters<typeof update>[0];
  const intercomUser = $derived<UserArgs | undefined>(
    $session.data && $intercomQuery.data
      ? {
          // eslint-disable-next-line camelcase
          user_id: $session.data.user.id,
          email: $session.data.user.email,
          name: `${$session.data.user.firstName} ${$session.data.user.lastName}`,
          // eslint-disable-next-line camelcase
          created_at: $session.data.user.createdAt.getTime(),
          // eslint-disable-next-line camelcase
          session_duration: 86400000,
          // eslint-disable-next-line camelcase
          intercom_user_jwt: $intercomQuery.data.token,
          company: {
            // eslint-disable-next-line camelcase
            company_id: activeOrg?.id,
            name: activeOrg?.name,
            // eslint-disable-next-line camelcase
            created_at: activeOrg?.createdAt.getTime(),
          },
        }
      : undefined
  );
  $effect(() => {
    if (intercomUser) update(intercomUser);
  });
</script>
