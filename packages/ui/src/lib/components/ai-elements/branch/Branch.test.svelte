<script lang="ts">
  import * as Branch from ".";
</script>

{#snippet firstBranch()}
  <span data-testid="branch-one">First branch</span>
{/snippet}

{#snippet secondBranch()}
  <span data-testid="branch-two">Second branch</span>
{/snippet}

<Branch.Root>
  <Branch.Messages children={[firstBranch, secondBranch]} />
  <Branch.Selector from="assistant">
    <Branch.Previous />
    <Branch.Page />
    <Branch.Next />
  </Branch.Selector>
</Branch.Root>
