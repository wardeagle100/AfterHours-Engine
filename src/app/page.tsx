import { CheckoutCta } from "@/components/checkout/CheckoutCta";
import { StateHealthNotices } from "@/components/compliance/StateHealthNotices";
import { siteConfig, getCheckoutFlags } from "@/config/siteConfig";
import { AgeClickwrapDemo } from "./age-clickwrap-demo";

export default function HomePage() {
  const { studio, series, character, pricing, payments } = siteConfig;
  const flags = getCheckoutFlags();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-10 px-4 py-16">
      <header className="space-y-3">
        <p className="text-sm uppercase tracking-[0.2em] text-zinc-500">
          {studio.name}
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-zinc-50">
          {series.title}
        </h1>
        <p className="text-lg text-zinc-400">
          Featuring {character.name} — fictional, 25+. Consensual romantic-erotic
          POV. Spoken-name personalization over pre-rendered scenes.
        </p>
      </header>

      <StateHealthNotices isLandingPage region={undefined} />

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">
          Unlock Episode 1
        </h2>
        <CheckoutCta />
        <ul className="space-y-1 text-sm text-zinc-500">
          <li>
            Default rail: {payments.defaultLiveRail}
            {flags.nowpaymentsEnabled ? " (live)" : ""}
          </li>
          <li>
            Fanvue: Experiences + OAuth
            {flags.fanvueExperiencesEnabled ? " (scaffolded)" : " off"} — no
            Checkout Links
          </li>
          <li>
            Post-unlock opt-in via {pricing.postUnlockOptIn.channels.join(" / ")}{" "}
            for {pricing.postUnlockOptIn.purpose}
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">
          Age gate
        </h2>
        <AgeClickwrapDemo />
      </section>

      <p className="text-sm text-zinc-600">
        Public free path is R-rated only. Crypto unlock needs age_verified.
        Fanvue fulfilment is Experiences + signed webhooks only; purchaseResult
        is UI-only. Adult AI remains OK on the verified creator profile path.
      </p>
    </div>
  );
}
