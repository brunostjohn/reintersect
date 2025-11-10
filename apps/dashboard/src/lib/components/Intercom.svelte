<script lang="ts">
  import { boot, shutdown, update, Intercom } from "@intercom/messenger-js-sdk";
  import { onMount } from "svelte";
  import { PUBLIC_INTERCOM_APP_ID } from "$env/static/public";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { currentOrg, meMember } from "@reintersect/backend/zeroSchema";

  const meMemberQuery = useZeroQuery((auth) => meMember(auth, { memberId: auth.memberId }));
  const activeOrg = useZeroQuery((auth) => currentOrg(auth, { memberId: auth.memberId }));
  const auth = useAuthContext();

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
    meMemberQuery.current && auth.intercomToken && activeOrg.current && meMemberQuery.current.user
      ? {
          user_id: meMemberQuery.current.user.id,
          email: meMemberQuery.current.user.email,
          name: `${meMemberQuery.current.user.firstName} ${meMemberQuery.current.user.lastName}`,

          created_at: meMemberQuery.current.user.createdAt,

          session_duration: 86400000,

          intercom_user_jwt: auth.intercomToken,
          company: {
            company_id: activeOrg.current?.id,
            name: activeOrg.current?.name,

            created_at: activeOrg.current?.createdAt,
          },
        }
      : undefined
  );
  $effect(() => {
    if (intercomUser && auth.intercomToken && meMemberQuery.current?.user)
      try {
        update(intercomUser);
      } catch (e) {
        console.error(e);
      }
  });
</script>
