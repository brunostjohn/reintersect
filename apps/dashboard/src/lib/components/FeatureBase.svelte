<script lang="ts">
  import { eden } from "$lib/backendClient";
  import { useSession } from "$lib/hooks";

  const session = useSession();
  const orgsQuery = eden.organisations.get.createQuery();
  const featurebaseQuery = eden.member.featurebase.get.createQuery();
  const activeOrg = $derived($orgsQuery.data?.find?.(({ active }) => active));

  let featurebaseIsIdentified = $state(false);

  $effect(() => {
    if (
      !session?.user ||
      !session?.user?.id ||
      !session?.user?.email ||
      !session?.user?.firstName ||
      !session?.user?.lastName ||
      !activeOrg ||
      !$featurebaseQuery.data?.token ||
      !$featurebaseQuery.data?.userHash ||
      featurebaseIsIdentified
    ) {
      return;
    }

    // eslint-disable-next-line no-undef
    Featurebase("identify", {
      organization: "reintersect",
      email: session.user.email,
      name: `${session.user.firstName} ${session.user.lastName}`,
      userId: session.user.id,
      jwtToken: $featurebaseQuery.data?.token,
      userHash: $featurebaseQuery.data?.userHash,
      // @ts-expect-error - i know for a fact this exists
      profilePicture: session.user.imageUrl,
      companies: $orgsQuery.data?.map(({ id, name, createdAt }) => ({
        id,
        name,
        createdAt: createdAt.toISOString(),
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
        usersName: `${session.user.firstName}`,
        autoOpenForNewUpdates: true,
      },
      theme: "dark",
      locale: "en",
    });
  });
</script>
