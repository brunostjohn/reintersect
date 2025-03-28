<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import PersonItem from "./PersonItem.svelte";
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase">Favourites</Sidebar.GroupLabel>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      <TeamsCollapsible name="Leadership" emoji="🤝🏻" slug="leadership" />
      <PersonItem
        firstName="Fabia"
        lastName="Beacus"
        slug="fabia-beacus"
        image="https://media.licdn.com/dms/image/v2/D4E03AQHA2Fg0nMekOQ/profile-displayphoto-shrink_800_800/B4EZSIww.iG0Ac-/0/1737461279723?e=1748476800&v=beta&t=quPP19LDHAAGAthAtMuSq_LOhJhLXZrEv65E4HO8FeQ"
      />
      <TeamsCollapsible name="Engineering" emoji="🖥️" slug="engineering" />
      <TeamsCollapsible name="Design" emoji="🎨" slug="design" />
      <PersonItem
        firstName="Evan"
        lastName="Gordon"
        slug="evan-gordon"
        image="https://media.licdn.com/dms/image/v2/D4E03AQH6TDfPKRCujQ/profile-displayphoto-shrink_800_800/B4EZSYMrBeGgAg-/0/1737720247099?e=1748476800&v=beta&t=oHWeEstJOCWFxi8IMyCTzrzs9KoEJrDpHmC_Y-aw54M"
      />
      <TeamsCollapsible name="Marketing" emoji="🗣️" slug="marketing" />
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
