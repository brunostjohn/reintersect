<script lang="ts">
  import { boot, shutdown, update } from "@intercom/messenger-js-sdk";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { queries } from "@reintersect/zero";
  import { onMount } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { PUBLIC_INTERCOM_APP_ID } from "$env/static/public";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const activeOrg = useZeroQuery(() => queries.orgs.current());
  const auth = useAuthContext();

  onMount(() => {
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
          name: userDisplayName(meMemberQuery.current.user),

          created_at: meMemberQuery.current.user.createdAt,

          session_duration: 86_400_000,

          intercom_user_jwt: auth.intercomToken,
          company: {
            company_id: activeOrg.current?.id,
            name: activeOrg.current?.name,

            created_at: activeOrg.current?.createdAt,
          },
        }
      : undefined,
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

<svelte:head>
  <script type="text/javascript">
    (() => {
      var w = window;
      var ic = w.Intercom;
      var ic;
      if (typeof ic === "function") {
        ic("reattach_activator");
        ic("update", w.intercomSettings);
      } else {
        var d = document;
        var i = function () {
          i.c(arguments);
        };
        i.q = [];
        i.c = (args) => {
          i.q.push(args);
        };
        w.Intercom = i;
        var l = () => {
          var s = d.createElement("script");
          s.type = "text/javascript";
          s.src = "https://widget.intercom.io/widget/vxq786hb";
          s.async = true;
          var x = d.getElementsByTagName("script")[0];
          x.parentNode.insertBefore(s, x);
          window.dispatchEvent(new CustomEvent("ptupdate"));
        };
        if (document.readyState === "complete") {
          l();
        } else if (w.attachEvent) {
          w.attachEvent("onload", l);
        } else {
          w.addEventListener("load", l, false);
        }
      }
    })();
  </script>
</svelte:head>
