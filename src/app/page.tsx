import { siteConfig } from "@/config/siteConfig";
import { AgeClickwrapDemo } from "./age-clickwrap-demo";

export default function HomePage() {
  const { studio, series, character, pricing } = siteConfig;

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

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">
          Episode 1
        </h2>
        <ul className="space-y-2 text-zinc-300">
          <li>{pricing.episode1.intro.label}</li>
          <li>
            {pricing.episode1.fanvue.label}: ${pricing.episode1.fanvue.priceUsd.toFixed(2)}
          </li>
          <li>
            {pricing.episode1.nowpayments.label}: $
            {pricing.episode1.nowpayments.priceUsd.toFixed(2)} (
            {pricing.episode1.nowpayments.currencies.join(" / ")}) — requires
            age verification
          </li>
          <li>
            After unlock: opt in via{" "}
            {pricing.postUnlockOptIn.channels.join(" / ")} for{" "}
            {pricing.postUnlockOptIn.purpose}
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
        Public free path is R-rated only. Regulated jurisdictions route to
        Fanvue age-verified checkout. Crypto unlock needs age_verified.
      </p>
    </div>
  );
}
