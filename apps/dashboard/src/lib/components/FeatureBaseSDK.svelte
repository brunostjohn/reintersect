<svelte:head>
  <script type="text/partytown">
    !((e, t) => {
      const a = "featurebase-sdk";
      function n() {
        if (!t.getElementById(a)) {
          // biome-ignore lint/correctness/noInnerDeclarations: not our code
          // biome-ignore lint/suspicious/noVar: not our code
          // biome-ignore lint/nursery/noShadow: not our code
          var e = t.createElement("script");
          (e.id = a),
            // biome-ignore lint/complexity/noCommaOperator: not our code
            (e.src = "https://do.featurebase.app/js/sdk.js"),
            t
              .getElementsByTagName("script")[0]
              .parentNode.insertBefore(e, t.getElementsByTagName("script")[0]);
        }
      }
      // biome-ignore lint/suspicious/noDoubleEquals: not our code
      typeof e.Featurebase != "function" &&
        // biome-ignore lint/suspicious/noAssignInExpressions: not our code
        (e.Featurebase = function () {
          // biome-ignore lint/suspicious/noAssignInExpressions: not our code
          // biome-ignore lint/complexity/noArguments: not our code
          (e.Featurebase.q = e.Featurebase.q || []).push(arguments);
          // biome-ignore lint/complexity/noCommaOperator: not our code
        }),
        t.readyState === "complete" || t.readyState === "interactive"
          ? n()
          : t.addEventListener("DOMContentLoaded", n);
    })(window, document);
  </script>
</svelte:head>
