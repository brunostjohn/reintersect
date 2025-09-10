<script lang="ts">
  import { eden } from "$lib/backendClient";
  import { useSession } from "$lib/hooks";
  import { useZeroQuery } from "$lib/components/zero";
  import { myOrgs } from "@reintersect/backend/zeroSchema";

  const session = useSession();
  const orgsQuery = useZeroQuery(() => myOrgs({ userId: $session.data?.member?.userId }));
  const featurebaseQuery = eden.member.featurebase.get.createQuery();

  let featurebaseIsIdentified = $state(false);

  $effect(() => {
    if (
      !session?.user ||
      !session?.user?.id ||
      !session?.user?.email ||
      !session?.user?.firstName ||
      !session?.user?.lastName ||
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
        usersName: `${session.user.firstName}`,
        autoOpenForNewUpdates: true,
      },
      theme: "dark",
      locale: "en",
    });
  });
</script>
