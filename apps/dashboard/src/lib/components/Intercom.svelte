<script lang="ts">
  import { boot, shutdown, update, Intercom } from "@intercom/messenger-js-sdk";
  import { onMount } from "svelte";
  import { PUBLIC_INTERCOM_APP_ID } from "$env/static/public";
  import { useSession } from "$lib/hooks";
  import { eden } from "$lib/backendClient";
  import { useZeroQuery } from "$lib/components/zero";
  import { currentOrg } from "@reintersect/backend/zeroSchema";

  const session = useSession();
  const activeOrg = useZeroQuery(() => currentOrg({ memberId: $session.data?.member?.id }));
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
    $session.data && $intercomQuery.data && activeOrg.current
      ? {
          user_id: $session.data.user.id,
          email: $session.data.user.email,
          name: `${$session.data.user.firstName} ${$session.data.user.lastName}`,

          created_at: $session.data.user.createdAt.getTime(),

          session_duration: 86400000,

          intercom_user_jwt: $intercomQuery.data.token,
          company: {
            company_id: activeOrg.current?.id,
            name: activeOrg.current?.name,

            created_at: new Date(activeOrg.current?.createdAt).getTime(),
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
