import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/seo";
import {
  Gift,
  Building2,
  Wallet,
  UserCheck,
  CalendarClock,
  MessageSquare,
  Star,
  Ban,
  Dices,
  Bell,
  ShieldCheck,
  Lock,
  Info,
  Mail,
  Phone,
  ArrowRight,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

// Official rules for "The 12 Days of Rinse It Off" (Dec 13-24, 2026, drawing Dec 25).
// Entry tracking (GHL tags giveaway-dayN / giveaway-share-dayN / giveaway-quote-*) and the
// drawing script live in ~/brain/systems/content-engine/giveaway_draw.py; see the brain hub.
export const metadata: Metadata = pageMeta({
  title: "The 12 Days of Rinse It Off: official giveaway rules",
  description:
    "How to enter The 12 Days of Rinse It Off, Dec 13 to 24, 2026: daily entries on Instagram and Facebook, bonus entries, the prize and how the winner is picked.",
  path: "/giveaway",
  noindex: true,
});

const IG = "@rinseitoffofficial";
const IG_URL = "https://www.instagram.com/rinseitoffofficial/";
const PHONE_DISPLAY = "(971) 626-4146";
const PHONE_TEL = "tel:+19716264146";

const a = "font-semibold text-[#1A6E93] underline";

function Rule({ icon: Icon, title, children }: { icon: typeof Gift; title: string; children: ReactNode }) {
  return (
    <article>
      <h2
        className="flex items-center gap-3 text-xl font-semibold text-[#0C1215] md:text-2xl"
        style={{ fontFamily: "var(--font-display)" }}
      >
        <Icon className="h-5 w-5 shrink-0 text-[#1A6E93]" aria-hidden />
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-base leading-relaxed text-[#3B4247]">{children}</div>
    </article>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-6 marker:font-semibold marker:text-[#0C1215]">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ol>
  );
}

export default function GiveawayRulesPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="relative overflow-hidden bg-[#62C4EB] pt-28 pb-14 md:pt-32 md:pb-20">
          <div className="container-site">
            <p className="flex items-center gap-2 text-sm font-medium text-[#0C1215]/85">
              <span className="inline-block h-2 w-2 rounded-[3px] bg-[#2E9BC6]" aria-hidden />
              Official rules
            </p>
            <h1
              className="mt-3 max-w-3xl text-[clamp(2rem,5vw,3.6rem)] leading-[1.02] tracking-[-0.03em] text-[#0C1215]"
              style={{ fontFamily: "var(--font-display)", fontWeight: 600 }}
            >
              The 12 Days of Rinse It Off
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#0C1215]/80">
              Twelve days of questions, one coast trip for the winner. Here is everything about how
              the giveaway works, written so you only have to read it once.
            </p>
          </div>
        </section>

        <section className="bg-retro-paper py-16 md:py-24">
          <div className="container-site">
            <div className="mx-auto max-w-3xl space-y-12 md:space-y-14">
              <article className="rounded-[4px] bg-retro-pool p-6 ring-1 ring-retro-line md:p-8">
                <h2
                  className="text-xl font-semibold text-[#0C1215] md:text-2xl"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  The short version
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#3B4247]">
                  From December 13 to December 24, 2026, we post one question a day on Instagram and
                  Facebook. Answer it in the comments and send us that day&apos;s secret word by
                  direct message, and you have one entry for that day. Bonus entries come from
                  sharing on Instagram, requesting a free quote, and sending us a friend who requests
                  one. On December 25 we draw one winner at random for $350 toward a stay at The
                  Louie Boutique Motel in Newport, Oregon, plus a road-trip kit from two Portland-area
                  shops.
                </p>
              </article>

              <Rule icon={Building2} title="Who is running the giveaway">
                <p>
                  The sponsor is Rinse It Off (a DBA of Fresh Rinse, LLC), an exterior cleaning company
                  in the Portland, Oregon area. You can reach us at{" "}
                  <a href="mailto:hello@rinseitoff.com" className={a}>hello@rinseitoff.com</a> or{" "}
                  <a href={PHONE_TEL} className={a}>{PHONE_DISPLAY}</a>.
                </p>
              </Rule>

              <Rule icon={Wallet} title="No purchase necessary">
                <p>
                  You don&apos;t have to buy anything to enter or to win, and buying something from
                  us won&apos;t improve your chances. Requesting a free quote earns bonus entries,
                  but a quote request is free and doesn&apos;t commit you to anything.
                </p>
              </Rule>

              <Rule icon={UserCheck} title="Who can enter">
                <p>
                  You must be 18 or older and a legal resident of the United States. You don&apos;t
                  have to live near Portland to enter or to win. The one exception is the quote
                  bonus, which needs a property in our service area (more on that below). Rinse It Off
                  owners, crew and the people who live with them can&apos;t enter.
                </p>
              </Rule>

              <Rule icon={CalendarClock} title="When">
                <p>
                  The giveaway starts Sunday, December 13, 2026 at 9:00 am Pacific time and ends
                  Thursday, December 24, 2026 at 11:59 pm Pacific time. A new post goes up each
                  morning, one for each of the 12 days.
                </p>
                <p>
                  Each day&apos;s entry counts on its own day only. Your comment and that day&apos;s
                  secret word have to reach us by 11:59 pm Pacific time on the day the post went up.
                  A word that arrives on a later day doesn&apos;t count.
                </p>
              </Rule>

              <Rule icon={MessageSquare} title="How to enter each day">
                <p className="font-semibold text-[#0C1215]">On Instagram, do all four:</p>
                <Steps
                  items={[
                    <>Follow <a href={IG_URL} className={a}>{IG}</a>.</>,
                    <>Comment your answer to that day&apos;s question on that day&apos;s post.</>,
                    <>Tag a friend in that same comment.</>,
                    <>Send us that day&apos;s secret word by direct message. The word is in that day&apos;s video.</>,
                  ]}
                />
                <p className="pt-2 font-semibold text-[#0C1215]">On Facebook, do all three:</p>
                <Steps
                  items={[
                    <>Follow or like the Rinse It Off page.</>,
                    <>Comment your answer to that day&apos;s question on that day&apos;s post.</>,
                    <>Send us that day&apos;s secret word on Messenger.</>,
                  ]}
                />
                <p className="pt-2">
                  Tagging a friend isn&apos;t required on Facebook. You can enter once per day, so the
                  most daily entries anyone can have is 12. Entering on both Instagram and Facebook on
                  the same day still counts as one entry for that day.
                </p>
              </Rule>

              <Rule icon={Star} title="Bonus entries">
                <p>
                  Bonus entries only count if you also have at least one valid daily entry.
                </p>
                <ul className="list-disc space-y-3 pl-6">
                  <li>
                    <span className="font-semibold text-[#0C1215]">Share to your Instagram story: 1 entry a day, up to 12.</span>{" "}
                    Share that day&apos;s post to your Instagram story and tag {IG} in it. One share
                    entry per person per day. Sharing on Facebook is welcome, but it doesn&apos;t earn
                    entries.
                  </li>
                  <li>
                    <span className="font-semibold text-[#0C1215]">Request a free quote: 5 entries.</span>{" "}
                    Ask for a free quote at{" "}
                    <a href="/book?src=12days-site" className={a}>rinseitoff.com/book</a> for a property
                    in our <a href="/areas" className={a}>service area</a>. It has to be a real request
                    for a property you live in, own or manage, and it counts once per household for the whole
                    giveaway. Put your Instagram or Facebook name on the form so we can match the
                    quote to your entries. We confirm every request before it counts.
                  </li>
                  <li>
                    <span className="font-semibold text-[#0C1215]">Send us a friend: 5 entries per friend.</span>{" "}
                    When someone you sent requests a real quote for a property in our service area and
                    writes your name or handle in the &ldquo;Who sent you?&rdquo; box on the form, you get
                    5 entries. Each household you send counts once.
                  </li>
                </ul>
                <p>
                  Quote requests made only to collect entries don&apos;t count. That means fake
                  requests, repeat requests for the same household, properties outside our service area,
                  and requests from people with no plan to hire anyone. Those earn nothing and can
                  disqualify every entry from the person who sent them.
                </p>
              </Rule>

              <Rule icon={Ban} title="Limits">
                <p>
                  One person, one Instagram account and one Facebook account. Entries made from extra
                  accounts, fake accounts, bots or any automated tool don&apos;t count, and neither do
                  entries that break Instagram&apos;s or Facebook&apos;s own rules.
                </p>
              </Rule>

              <Rule icon={Dices} title="How the winner is picked">
                <p>
                  On December 25, 2026 we draw one winner at random from all valid entries. Every
                  valid entry is one chance, so someone with 20 entries is twice as likely to win as
                  someone with 10. We also draw two alternates in the same drawing, in order. Your odds
                  depend on how many valid entries come in.
                </p>
                <p>
                  Before we announce anyone, a person on our team checks the winner&apos;s entries by
                  hand: the follow, the comments, the tagged friend on Instagram, the secret words and
                  any confirmed quote.
                </p>
              </Rule>

              <Rule icon={Bell} title="How the winner is told">
                <p>
                  We send the winner a direct message on the platform they entered on, on December 25,
                  2026. The winner has 72 hours from that message to reply. If we don&apos;t hear back
                  in time, or the winner doesn&apos;t meet these rules, the prize goes to the first
                  alternate, and so on. We may ask the winner to confirm their name and age before we
                  hand over the prize.
                </p>
              </Rule>

              <Rule icon={Gift} title="The prize">
                <p>
                  $350 toward a stay of two or more nights at The Louie Boutique Motel in the Nye Beach
                  neighborhood of Newport, Oregon, plus a road-trip kit from two shops in the Portland
                  area worth about $100. The approximate retail value of the whole prize is up to $450.
                </p>
                <p>
                  We arrange the $350 directly with the motel. Dates depend on the motel&apos;s
                  availability and its own booking terms, and anything beyond the $350 (extra nights,
                  travel, food, taxes) is the winner&apos;s to cover. The prize can&apos;t be exchanged
                  for cash, and it can&apos;t be swapped for something else, except that we may
                  substitute something of equal or greater value if part of it becomes unavailable.
                </p>
              </Rule>

              <Rule icon={ShieldCheck} title="Our right to disqualify">
                <p>
                  We can disqualify fake, duplicate or automated entries, fake or repeat quote
                  requests, and anyone who tampers with the giveaway or behaves abusively toward other
                  entrants or our team. If something outside our control stops the giveaway from
                  running fairly, we can change or end it and draw from the valid entries received up
                  to that point.
                </p>
              </Rule>

              <Rule icon={Lock} title="Your information">
                <p>
                  We use what you send us to run the giveaway, to reach entrants and the winner, and,
                  if you request a quote, to answer that request. We may share the winner&apos;s first
                  name and social handle when we announce the result. Everything else is covered by our{" "}
                  <a href="/privacy" className={a}>Privacy Policy</a>.
                </p>
              </Rule>

              <Rule icon={Info} title="Instagram and Facebook">
                <p>
                  This promotion is in no way sponsored, endorsed or administered by, or associated
                  with, Instagram, Facebook or Meta. You are giving your information to Rinse It Off,
                  not to Instagram or Facebook. By entering, you release Instagram, Facebook and Meta
                  from any liability connected with this giveaway.
                </p>
              </Rule>

              <article className="rounded-[4px] bg-retro-pool p-6 ring-1 ring-retro-line md:p-8">
                <h2
                  className="text-xl font-semibold text-[#0C1215] md:text-2xl"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Questions?
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#3B4247]">
                  Send us a message on Instagram or Facebook, or write to us. A real person answers.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <a
                    href="/book?src=12days-site"
                    className="group inline-flex min-h-11 items-center gap-2 rounded-[14px] btn-print bg-[#F2B632] px-6 py-3.5 text-sm font-semibold text-[#0C1215] transition-colors hover:bg-[#F6C451] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A6E93] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] motion-reduce:transition-none"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    Request a free quote
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" aria-hidden />
                  </a>
                  <a
                    href="mailto:hello@rinseitoff.com"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-[#0C1215] hover:text-[#1A6E93] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A6E93] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF]"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    <Mail className="h-4 w-4 text-[#1A6E93]" aria-hidden />
                    hello@rinseitoff.com
                  </a>
                  <a
                    href={PHONE_TEL}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-[#0C1215] hover:text-[#1A6E93] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A6E93] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF]"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    <Phone className="h-4 w-4 text-[#1A6E93]" aria-hidden />
                    {PHONE_DISPLAY}
                  </a>
                </div>
              </article>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
