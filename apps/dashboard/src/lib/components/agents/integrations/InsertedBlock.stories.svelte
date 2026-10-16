<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import InsertedBlock from "./InsertedBlock.svelte";
  import { STORY_INSERTED } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Prepared integration block",
    component: InsertedBlock,
  });

  const BROKEN_TREE = { ...STORY_INSERTED, tree: { ...STORY_INSERTED.tree, content: [] } };

  const LONG_CIRCLE = "Release coordination for the Friday web and API launches";
</script>

<Story name="Ready to post in its circle" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <InsertedBlock
      output={STORY_INSERTED}
      attribution={{ name: "Acme Deploys" }}
      circleName="Releases"
      onPost={() => undefined}
      onCopy={() => Promise.resolve()}
    />
  </div>
</Story>

<Story name="Ready to copy" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <InsertedBlock
      output={STORY_INSERTED}
      attribution={{ name: "Acme Deploys" }}
      onPost={() => undefined}
      onCopy={() => Promise.resolve()}
    />
  </div>
</Story>

<Story name="Long circle name" asChild>
  <div class="bg-background mx-auto max-w-sm p-4">
    <InsertedBlock
      output={STORY_INSERTED}
      attribution={{ name: "Acme Deploys" }}
      circleName={LONG_CIRCLE}
      onPost={() => undefined}
      onCopy={() => Promise.resolve()}
    />
  </div>
</Story>

<Story name="Copy fails" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <InsertedBlock
      output={STORY_INSERTED}
      attribution={{ name: "Acme Deploys" }}
      circleName="Releases"
      onPost={() => undefined}
      onCopy={() => Promise.reject(new Error("Clipboard blocked"))}
    />
  </div>
</Story>

<Story name="Tree falls back to the summary" asChild>
  <div class="bg-background mx-auto max-w-xl p-4">
    <InsertedBlock output={BROKEN_TREE} onPost={() => undefined} onCopy={() => Promise.resolve()} />
  </div>
</Story>
