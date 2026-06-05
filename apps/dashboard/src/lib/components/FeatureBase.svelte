<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import Featurebase, {
    clearConfig,
    destroyChangelog,
    initChangelog,
    shutdown,
    update,
  } from "featurebase-js";
  import { onMount } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";
  import { PUBLIC_FEATUREBASE_APP_ID } from "$env/static/public";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const orgsQuery = useZeroQuery(() => queries.orgs.myOrgs());

  const auth = useAuthContext();
  const isPlaywright = !!import.meta.env.VITE_PLAYWRIGHT;

  onMount(() => {
    Featurebase({
      appId: PUBLIC_FEATUREBASE_APP_ID,
      featurebaseJwt: isPlaywright ? undefined : auth.featurebaseToken,
    });

    initChangelog({
      dropdown: {
        enabled: false,
        placement: "right",
      },
      changelogCard: {
        enabled: !isPlaywright,
        layout: { position: "bottom-right" },
        theme: {
          borderColor: "#27272a",
          backgroundColor: "#09090b",
          titleColor: "#FAFAFA",
          descriptionColor: "#A1A1AA",
          borderRadius: 16,
        },
      },
      popup: {
        enabled: true,
        usersName: `${meMemberQuery.current?.user?.firstName}`,
      },
      theme: "dark",
      locale: "en",
    });

    return () => {
      destroyChangelog();
      shutdown();
      clearConfig();
    };
  });

  $effect(() => {
    if (isPlaywright) return;

    const user = meMemberQuery.current?.user;

    if (!user?.id) return;
    if (!user.email) return;
    if (!user.firstName) return;
    if (!user.lastName) return;
    if (!auth.featurebaseToken) return;
    if (!auth.featurebaseHash) return;

    update({
      organization: "reintersect",
      email: user.email,
      name: `${user.firstName} ${user.lastName}`,
      userId: user.id,
      featurebaseJwt: auth.featurebaseToken,
      userHash: auth.featurebaseHash,
      profilePicture: wrapApollo(user.image),
      companies: orgsQuery.current?.map(({ id, name, createdAt }) => ({
        id,
        name,
        createdAt: new Date(createdAt).toISOString(),
      })),
    });
  });
</script>
