<script lang="ts">
  import Waitlist from "$lib/components/Waitlist.svelte";
  import ClosingSculpture from "./ClosingSculpture.svelte";
  import "./closing-invitation.css";

  interface Props {
    suspended: boolean;
  }

  const { suspended }: Props = $props();
</script>

<section class="closing-invitation" aria-labelledby="homepage-closing-title">
  <ClosingSculpture {suspended} />
  <div class="closing-invitation-copy">
    <h2 id="homepage-closing-title">Bring something<br>you’re building.</h2>
    <p>
      Start with one real project and the people working on it. Join early and help shape what
      Reintersect becomes.
    </p>
    <Waitlist inputId="homepage-closing-email" surface="closing" />
  </div>
</section>
