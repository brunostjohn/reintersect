<script lang="ts">
  import { page } from "$app/state";
  import { LoginForm } from "$lib/components/auth";
  import { API_URL } from "$lib/constants";

  const { search } = page.url;
  const continueTo = search === "" ? undefined : `${API_URL}/auth/mcp/authorize${search}`;
</script>

<LoginForm overrideDescription="To connect your agent, please sign in." {continueTo} />
