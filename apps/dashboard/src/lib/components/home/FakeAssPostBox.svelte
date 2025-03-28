<script>
  import { Button } from "@reintersect/ui";
  import { UserAvatar } from "../ui";
</script>

<Button variant="outline" class="flex h-fit w-full items-center justify-start gap-2 p-4">
  <UserAvatar />
  <p class="text-muted-foreground">What do you want to talk about?</p>
  <Button class="pointer-events-none ml-auto">Post</Button>
</Button>
