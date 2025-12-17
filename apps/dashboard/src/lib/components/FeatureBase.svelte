<script lang="ts">
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  const meMemberQuery = useZeroQuery((auth) =>
    queries.people.meMember({ memberId: auth.memberId })
  );
  const orgsQuery = useZeroQuery((auth) =>
    queries.orgs.myOrgs({ userId: auth.userId, memberId: auth.memberId })
  );

  const auth = useAuthContext();

  let featurebaseIsIdentified = $state(false);

  $effect(() => {
    if (
      !meMemberQuery.current ||
      !meMemberQuery.current?.user?.id ||
      !meMemberQuery.current?.user?.email ||
      !meMemberQuery.current?.user?.firstName ||
      !meMemberQuery.current?.user?.lastName ||
      !auth.featurebaseToken ||
      !auth.featurebaseHash ||
      featurebaseIsIdentified
    ) {
      return;
    }

    // eslint-disable-next-line no-undef
    Featurebase("identify", {
      organization: "reintersect",
      email: meMemberQuery.current?.user?.email,
      name: `${meMemberQuery.current?.user?.firstName} ${meMemberQuery.current?.user?.lastName}`,
      userId: meMemberQuery.current?.user?.id,
      jwtToken: auth.featurebaseToken,
      userHash: auth.featurebaseHash,
      profilePicture: wrapApollo(meMemberQuery.current?.user?.image),
      companies: orgsQuery.current?.map(({ id, name, createdAt }) => ({
        id,
        name,
        createdAt: new Date(createdAt).toISOString(),
      })),
    });

    featurebaseIsIdentified = true;

    // eslint-disable-next-line no-undef
    Featurebase("init_changelog_widget", {
      organization: "reintersect",
      dropdown: {
        enabled: false,
        placement: "right",
      },
      popup: {
        enabled: true,
        usersName: `${meMemberQuery.current?.user?.firstName}`,
        autoOpenForNewUpdates: true,
      },
      theme: "dark",
      locale: "en",
    });
  });
</script>
