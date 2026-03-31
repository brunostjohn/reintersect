<script lang="ts">
  import { Logo, TeamMember, Testimonial, Waitlist } from "$lib/components";
  import { BrunoSignature, FabiaSignature, PowersSignature } from "$lib/components/signatures";
  import { Heading, Highlight, Paragraph, Section } from "$lib/components/typography";
</script>

<main
  class="mx-auto my-8 flex w-full max-w-screen-sm flex-col items-start justify-start gap-12 px-6 pb-12 sm:my-12 sm:gap-16 sm:px-4 sm:pb-16 md:my-24 md:gap-20 md:pb-24"
>
  <Logo class="mb-4 w-16 text-black dark:text-white sm:w-20 md:w-24" />

  <Section>
    <Heading>Something about work has gone missing.</Heading>

    <Paragraph>
      The feeling of finishing something that matters. The joy of building alongside people you
      actually know. The simple satisfaction of ideas that stick around long enough to become
      something. Somewhere between the pings and the threads and the endless scroll, we lost it. We
      started <Highlight>serving our tools instead of using them</Highlight>. We accepted noise as
      the price of doing your life's work. We let ourselves forget it was ever any different.
    </Paragraph>

    <Paragraph>Reintersect is here to help you <Highlight>remember</Highlight>.</Paragraph>

    <svelte:boundary>
      <Waitlist />
      {#snippet failed(_e: unknown, reset: () => void)}
        <div class="flex w-full flex-row items-center justify-center gap-2">
          <p class="mr-auto text-red-500">Failed to add to waitlist.</p>
          <button type="button" class="w-fit rounded-md bg-red-300 px-4 py-2" onclick={reset}>
            Try again
          </button>
        </div>
      {/snippet}
    </svelte:boundary>
  </Section>

  <Section>
    <Heading asElement="h2">You've felt it before.</Heading>

    <Paragraph>
      Staying up not because you had to but because you couldn't stop. Knowing what everyone was
      thinking without asking. Shipping something on Friday and spending the weekend excited, not
      exhausted. The work wasn't easy. It was just <Highlight>yours</Highlight>.
    </Paragraph>

    <Paragraph>
      Nothing since has come close. And you were told that's just what happens. That the price of
      growing up is selling out.
    </Paragraph>

    <Paragraph>We don't accept that.</Paragraph>
  </Section>

  <Section>
    <Heading asElement="h2">Communication is where work broke first.</Heading>
    <Paragraph>
      Chat became the default. Fast, disposable, infinite. When we started being reactive, we
      stopped finishing thoughts. Pings replaced presence. Staying on top became a second job,
      before it became impossible.
    </Paragraph>

    <Paragraph>
      So we wrote more docs nobody reads. Created more channels to monitor. Treated Slack as an
      infinite to-do list. The tools kept making things harder for us with every person that joined,
      but we blamed ourselves.
    </Paragraph>

    <Paragraph>
      That dread you feel when you open Slack on a Monday morning is <Highlight>not</Highlight> a
      personal failing. It's a design failure.
    </Paragraph>
  </Section>

  <Section>
    <Heading asElement="h2">Then AI promised to fix it.</Heading>

    <Paragraph>
      Make your Slack smarter. Automate your standups. AI agents for everything.
    </Paragraph>

    <Paragraph>Faster noise is <Highlight>still noise</Highlight>.</Paragraph>

    <Paragraph>
      Everyone is racing to automate the way we work. We stopped to ask whether the way we work was
      ever right. AI is a tool. A remarkable one, when it's aimed at the right problem. Most people
      aren't aiming. They're attempting to use it for everything. The technology should follow the
      people, not the other way around.
    </Paragraph>

    <Paragraph>
      We use it where it makes sense. Band-aids can't fix a broken foundation. So we reimagined work
      to not need one.
    </Paragraph>
  </Section>

  <Section>
    <Heading asElement="h2">We believe there is another way.</Heading>

    <Paragraph>
      We believe ideas deserve space to land whole. We believe your team's brilliance deserves more
      than a half-life of minutes. We believe structure should emerge from craft, not from your
      constant vigilance.
    </Paragraph>

    <Paragraph>
      The best work still comes from <Highlight>humans, together</Highlight> - not scattered across
      channels, but moving in circles that keep them close. You can grow and stay whole. Build
      something massive and still feel like yourselves.
    </Paragraph>

    <Paragraph>
      That's what Reintersect means. The people you build with should
      <Highlight>never stop crossing paths</Highlight>.
    </Paragraph>
  </Section>

  <Section>
    <Heading asElement="h2">Reintersect is that belief, made real.</Heading>

    <Paragraph>
      It's something built from first principles.
      <Highlight>Circles instead of channels</Highlight>. Conversations instead of chats. Your
      team's thinking - alive, structured, compounding. Without anyone becoming the communication
      janitor.
    </Paragraph>

    <Paragraph>
      New hires spend weeks ramping up instead of months. They walk in and understand how your team
      thinks. Ideas mature into decisions. And those decisions stick, because the reasoning that
      shaped them lives right next to them.
    </Paragraph>

    <Paragraph>
      We made a communication app so good, you won't need to write a best practices doc about it. It
      just works. And it feels like <Highlight>yours</Highlight>.
    </Paragraph>
  </Section>

  <Section>
    <Heading asElement="h2">The first chapter is being written.</Heading>

    <Paragraph>
      The doors are not yet open. Reintersect exists today only through the Cartographer Program, a
      handful of teams who joined us before the path was clear. They are shaping this alongside us.
      Their fingerprints are on everything.
    </Paragraph>

    <Paragraph>
      Different stages. Different industries. Different continents. YC founders and teams of ten
      moving faster than companies of a hundred. None of them know each other, but all of them found
      us the same way. Through the same pain. The same exhaustion. The same realization that
      something fundamental was broken. What they discovered inside was the same too:
      <Highlight>it doesn't have to be this way</Highlight>. And now it isn't.
    </Paragraph>

    <!-- <Testimonial name="Konstantin Wohlwend" titleAndCompany="Co-founder, Stack Auth (YC S24)">
      {#snippet text()}
        We've been using Reintersect for daily braindumps and it's been phenomenal! All our
        knowledge is now nicely categorized and finally we have a central place to track our team's
        progress.
      {/snippet}

      {#snippet image()}
        <enhanced:img
          src="$lib/assets/konsti.jpg"
          alt=""
          class="md:size-10 size-8 rounded-full saturate-0"
        />
      {/snippet}
    </Testimonial> -->
  </Section>

  <Section>
    <Heading asElement="h2">This is personal.</Heading>

    <Paragraph>Modern productivity made us hate our dream jobs.</Paragraph>

    <TeamMember name="Fabia Becaus" title="Co-founder, CEO">
      {#snippet text()}
        Worked on a team of 30 that outperformed competitors of 120. The system worked, but the
        people burnt out. So she built the thing that would have let them thrive.
      {/snippet}

      {#snippet image()}
        <enhanced:img
          src="$lib/assets/fabia.jpeg"
          alt="Fabia"
          class="size-28 min-w-28 rounded-full saturate-0 md:size-32 md:min-w-32"
        />
      {/snippet}
    </TeamMember>

    <TeamMember name="Bruno St John" title="Co-founder, CTO">
      {#snippet text()}
        Got to work at a company most people dream of joining. 500 pings a day took away the joy of
        doing the work he came there to do. So he left to make sure it never happens to anyone else.
      {/snippet}

      {#snippet image()}
        <enhanced:img
          src="$lib/assets/bruno.jpeg"
          alt="Bruno"
          class="size-28 min-w-28 rounded-full saturate-0 md:size-32 md:min-w-32"
        />
      {/snippet}
    </TeamMember>

    <TeamMember name="Austin Powers" title="Founding Engineer">
      {#snippet text()}
        Built extraordinary things at a company where leadership lost touch with the people building
        them. Watched great work die because nobody was truly connected. So he went to fix the gap.
      {/snippet}

      {#snippet image()}
        <enhanced:img
          src="$lib/assets/powers.jpeg"
          alt="Austin"
          class="size-28 min-w-28 rounded-full saturate-0 md:size-32 md:min-w-32"
        />
      {/snippet}
    </TeamMember>

    <Paragraph>
      The way we get things done is <Highlight>fundamentally broken</Highlight>. We built
      Reintersect because we can't stand by and let anyone's dream become a chore.
    </Paragraph>
  </Section>

  <Section>
    <Heading asElement="h2">The way we work is ready to change.</Heading>

    <Paragraph>
      We are an atelier in San Francisco, California. Small. Obsessive.
      <Highlight>Unreasonable about craft</Highlight>. Backed by Jeff Dean, Leah Culver, and others
      who've spent their lives shaping how the world builds.
    </Paragraph>

    <Paragraph>
      The next decade belongs to those who refuse to be devoured by productivity theatre. Who guard
      their depth. And who never forgot that the best work comes from
      <Highlight>humans, together</Highlight>.
    </Paragraph>

    <Paragraph>
      Because at a time when everyone's trying to replace everyone with AI, the biggest rebellion is
      to be <Highlight>human</Highlight>.
    </Paragraph>
  </Section>

  <Section class="w-full max-w-full">
    <Heading asElement="h2">We saved you a seat.</Heading>

    <Paragraph>
      If you've read this far, you already feel it. Something better is on its way. Leave your
      email. You'll be the first to know.
    </Paragraph>

    <svelte:boundary>
      <Waitlist />
      {#snippet failed(_e: unknown, reset: () => void)}
        <div class="flex w-full flex-row items-center justify-center gap-2">
          <p class="mr-auto text-red-500">Failed to add to waitlist.</p>
          <button type="button" class="w-fit rounded-md bg-red-300 px-4 py-2" onclick={reset}>
            Try again
          </button>
        </div>
      {/snippet}
    </svelte:boundary>

    <div class="flex w-full max-w-full flex-col items-start gap-6">
      <Paragraph>We can't wait to see you there,</Paragraph>
      <div class="flex w-full flex-row items-center gap-4 self-start">
        <div class="flex min-w-0 flex-col items-start gap-2">
          <FabiaSignature class="h-auto max-h-16 w-full" />
          <p class="text-sm text-primary/70">Fabia</p>
        </div>
        <p class="shrink-0">&amp;</p>
        <div class="flex min-w-0 flex-col items-start gap-2">
          <BrunoSignature class="h-auto max-h-16 w-full" />
          <p class="text-sm text-primary/70">Bruno</p>
        </div>
        <p class="shrink-0">&amp;</p>
        <div class="flex min-w-0 flex-col items-start gap-2">
          <PowersSignature class="h-auto max-h-16 w-full" />
          <p class="text-sm text-primary/70">Austin</p>
        </div>
      </div>
    </div>
  </Section>
</main>
