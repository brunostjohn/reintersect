<script lang="ts">
  import { createTiptap } from "@reintersect/tiptap/svelte";
  import { createPostPublisher } from "./publishPost.svelte";

  const titleEditor = createTiptap({ type: "title", disableDefaultExtensions: true });
  const contentEditor = createTiptap({ type: "posts" });
  const publisher = createPostPublisher({ title: titleEditor, content: contentEditor });

  export const setTitle = (text: string) => {
    titleEditor.clear();
    if (text.length > 0) titleEditor.editor.commands.insertContent(text);
  };
  export const setContent = (text: string) => {
    contentEditor.clear();
    if (text.length > 0) contentEditor.editor.commands.insertContent(text);
  };
  export const publish = (draftId?: string) =>
    publisher.publish({ circle: { id: "circle-id", slug: "circle-slug" }, draftId });
  export const isPending = () => publisher.isPending;
</script>
