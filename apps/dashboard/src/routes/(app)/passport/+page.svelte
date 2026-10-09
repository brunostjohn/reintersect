<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { afterNavigate, goto, replaceState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { PassportScreen, usePassport } from "$lib/components/passport";
  import { useTitle } from "$lib/hooks";

  const passport = usePassport();

  useTitle((titleStore) => {
    titleStore.title = m.passport_page_title();
  });

  const entry = page.url.searchParams.get("from");
  const source = entry === "menu" || entry === "import" || entry === "settings" ? entry : "direct";
  const origin = { inApp: false };

  afterNavigate(({ from }) => {
    if (from === null) return;

    origin.inApp = true;

    if (page.url.searchParams.has("from")) replaceState(resolve("/passport"), page.state);
  });

  const close = () => {
    if (origin.inApp) {
      history.back();
      return;
    }

    void goto(resolve("/"));
  };
</script>

<PassportScreen state={passport.state} {source} onRetry={passport.retry} onClose={close} />
