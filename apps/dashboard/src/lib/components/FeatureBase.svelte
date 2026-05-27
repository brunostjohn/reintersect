<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import Featurebase, { destroyChangelog, initChangelog, update } from "featurebase-js";
  import { onMount } from "svelte";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";
  import { PUBLIC_FEATUREBASE_APP_ID } from "$env/static/public";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const orgsQuery = useZeroQuery(() => queries.orgs.myOrgs());

  const auth = useAuthContext();

  let featurebaseIsIdentified = $state(false);

  onMount(() => {
    Featurebase({
      appId: PUBLIC_FEATUREBASE_APP_ID,
      featurebaseJwt: auth.featurebaseToken,
    });

    initChangelog({
      dropdown: {
        enabled: false,
        placement: "right",
      },
      changelogCard: {
        enabled: true,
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
    };
  });

  $effect(() => {
    if (
      !(
        meMemberQuery.current &&
        meMemberQuery.current?.user?.id &&
        meMemberQuery.current?.user?.email &&
        meMemberQuery.current?.user?.firstName &&
        meMemberQuery.current?.user?.lastName &&
        auth.featurebaseToken &&
        auth.featurebaseHash
      ) ||
      featurebaseIsIdentified
    ) {
      return;
    }

    update({
      organization: "reintersect",
      email: meMemberQuery.current?.user?.email,
      name: `${meMemberQuery.current?.user?.firstName} ${meMemberQuery.current?.user?.lastName}`,
      userId: meMemberQuery.current?.user?.id,
      featurebaseJwt: auth.featurebaseToken,
      userHash: auth.featurebaseHash,
      profilePicture: wrapApollo(meMemberQuery.current?.user?.image),
      companies: orgsQuery.current?.map(({ id, name, createdAt }) => ({
        id,
        name,
        createdAt: new Date(createdAt).toISOString(),
      })),
    });

    featurebaseIsIdentified = true;
  });
</script>
