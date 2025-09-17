<script lang="ts">
  import { eden } from "$lib/backendClient";
  import { useZeroQuery } from "$lib/components/zero";
  import { meMember, myOrgs } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  const meMemberQuery = useZeroQuery((auth) => meMember(auth));
  const orgsQuery = useZeroQuery((auth) => myOrgs(auth));
  const featurebaseQuery = eden.member.featurebase.get.createQuery();

  let featurebaseIsIdentified = $state(false);

  $effect(() => {
    if (
      !meMemberQuery.current ||
      !meMemberQuery.current?.user?.id ||
      !meMemberQuery.current?.user?.email ||
      !meMemberQuery.current?.user?.firstName ||
      !meMemberQuery.current?.user?.lastName ||
      !$featurebaseQuery.data?.token ||
      !$featurebaseQuery.data?.userHash ||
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
      jwtToken: $featurebaseQuery.data?.token,
      userHash: $featurebaseQuery.data?.userHash,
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
