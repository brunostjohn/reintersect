<script lang="ts" module>
  import type { Result } from "@effect-atom/atom";
  import type { Snippet } from "svelte";

  interface OnFailureProps<V, E> extends ResultProps<V, E> {
    onFailure: Snippet<[Result.Failure<V, E>]>;
  }

  interface OnErrorProps<V, E> extends ResultProps<V, E> {
    onError: Snippet<[E, Result.Failure<V, E>]>;
    onDefect: Snippet<[unknown, Result.Failure<V, E>]>;
  }

  interface ResultProps<V, E> {
    result: Result.Result<V, E>;
    onInitial: Snippet<[Result.Initial<V, E>]>;
    onSuccess: Snippet<[Result.Success<V, E>]>;
    onWaiting?: Snippet<[Result.Result<V, E>]>;
  }
</script>

<script lang="ts" generics="V,E">
  import { Cause } from "effect";

  const {
    result,
    onInitial,
    onSuccess,
    onWaiting,
    ...rest
  }: OnErrorProps<V, E> | OnFailureProps<V, E> = $props();

  const onFailureCase = $derived("onFailure" in rest);
  const onErrorCase = $derived("onError" in rest && "onDefect" in rest);

  const renderInitial = $derived(result._tag === "Initial" && !onWaiting);
  const renderSuccess = $derived(result._tag === "Success");
  const renderFailure = $derived(result._tag === "Failure" && onFailureCase && !onErrorCase);

  const e = $derived(result._tag === "Failure" ? Cause.failureOrCause(result.cause) : null);

  const renderDefect = $derived(!!e && e._tag === "Right" && onErrorCase && !onFailureCase);
  const renderError = $derived(!!e && e._tag === "Left" && onErrorCase && !onFailureCase);

  const renderWaiting = $derived((result.waiting || result._tag === "Initial") && !!onWaiting);
</script>

{#if renderInitial && result._tag === "Initial"}
  {@render onInitial?.(result)}
{/if}

{#if renderSuccess && result._tag === "Success"}
  {@render onSuccess?.(result)}
{/if}

{#if renderFailure && result._tag === "Failure" && "onFailure" in rest}
  {@render rest.onFailure?.(result)}
{/if}

{#if renderDefect && "onDefect" in rest && result._tag === "Failure"}
  {@render rest.onDefect?.(Cause.squash(result.cause), result)}
{/if}

{#if renderError && "onError" in rest && result._tag === "Failure" && e && e._tag === "Left"}
  {@render rest.onError?.(e.left, result)}
{/if}

{#if renderWaiting}
  {@render onWaiting?.(result)}
{/if}
