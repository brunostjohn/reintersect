<script>
  import { Separator } from "@reintersect/ui";
  import { Book, ChevronRight } from "@reintersect/ui/icons";
</script>

<img
  src="https://media.licdn.com/dms/image/v2/D4D3DAQFiNL2SThE7DA/image-scale_191_1128/image-scale_191_1128/0/1738131517635/earlybird_venture_capital_cover?e=1739804400&v=beta&t=W8RJafqT5afeMc6DX4Fq1-9AHgdFhQLu2fmoBj2VLuM"
  alt="blah"
/>
<div class="-mt-10">
  <div
    class="relative -top-10 z-[8] h-32 w-full bg-gradient-to-t from-[#1e1e1e] from-[60%] to-[#1e1e1e00]"
  ></div>
  <div class="relative -top-40 z-[9] h-full w-full px-8">
    <p class="-ml-3 mb-2 text-7xl">🧑‍✈️</p>
    <p class="text-4xl font-bold">Leadership</p>
    <div class="flex w-full gap-4">
      <div class="w-[70%]"></div>
      <Separator orientation="vertical" class="bg-muted-foreground/30" />
      <div class="w-[30%]">
        <p class="mb-3 text-xs font-semibold uppercase text-muted-foreground">Pinned</p>
        <ul class="mb-8 flex w-full flex-col gap-2">
          <li class="align-center flex flex-row items-center gap-2">
            <img
              src="https://upload.wikimedia.org/wikipedia/commons/thumb/d/d5/Slack_icon_2019.svg/1024px-Slack_icon_2019.svg.png"
              alt="Slack logo"
              class="h-4 w-4"
            />
            <p class="text-sm">Slack Channel</p>
            <ChevronRight class="ml-auto h-4 w-4 text-muted-foreground" />
          </li>
          <li class="align-center flex flex-row items-center gap-2">
            <Book class="h-4 w-4 text-pink-300" />
            <p class="text-sm">Team Wiki</p>
            <ChevronRight class="ml-auto h-4 w-4 text-muted-foreground" />
          </li>
          <li class="align-center flex flex-row items-center gap-2">
            <img
              src="https://cdn.worldvectorlogo.com/logos/jira-3.svg"
              alt="Jira logo"
              class="h-4 w-4"
            />
            <p class="text-sm">Jira Board</p>
            <ChevronRight class="ml-auto h-4 w-4 text-muted-foreground" />
          </li>
        </ul>
        <p class="mb-3 text-xs font-semibold uppercase text-muted-foreground">Members</p>
        <ul class="mb-6 flex w-full flex-col gap-2">
          <li class="align-center flex flex-row items-center gap-2">
            <img
              src="https://media.licdn.com/dms/image/v2/D4E03AQEM7WrKhRVXFg/profile-displayphoto-shrink_800_800/B4EZSxQhIAHMAc-/0/1738140699325?e=1744848000&v=beta&t=KyoGvcC1P8EfAXMLYu7LuOCRiuQDMeOPNy2WLUllZJo"
              alt="Slack logo"
              class="h-4 w-4 rounded-full"
            />
            <p class="text-sm">You</p>
          </li>
        </ul>
      </div>
    </div>
  </div>
</div>
