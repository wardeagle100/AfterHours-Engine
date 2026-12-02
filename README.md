# afterhours-engine

Compliance-hardened Next.js scaffold for **AfterHours** / **Room 412** / **Elena**.

This is a **new** engine repo (local first). It is separate from `wardeagle100/AfterHours` (reference only) and must **not** touch `wardeagle100/AmazingBot`.

## Stack

- Next.js App Router + TypeScript
- Postgres (`migrations/001_init.sql`)
- Bunny CDN token auth stubs
- Fanvue + NOWPayments webhook stubs
- Cloudflare geo middleware (`CF-IPCountry` / `CF-Region`)

## Hard locks (baked in)

See `src/config/compliance.ts` and `src/config/siteConfig.ts`:

- Zero real-person likenesses / LoRAs / celebs; Elena 100% fictional; characters 25+
- Consensual romantic-erotic POV only; banned acts + name blocklist
- US-first; regulated UK + listed US states stamped in middleware
- Public free = 2-min R-rated intro; **$5.99 NOWPayments = default CTA**; $7.99 Fanvue when `FANVUE_CHECKOUT_APPROVED`
- Fanvue adult Checkout Links need written approval (else SFW-only); creator-profile adult AI OK (80/20)
- Crypto unlock requires `age_verified`; 18+ clickwrap before explicit nodes
- Custodian footer from `NEXT_PUBLIC_CUSTODIAN_*`; 2257/AI consent offline only

## Scripts

```bash
npm install
npm run dev
npm run build
```

## Create the GitHub remote (user)

From this directory, after local commit:

```bash
cd /agent/repos/afterhours-engine
gh repo create afterhours-engine --private --source=. --push
```

Do **not** use App tokens that lack `repo` create if that fails — run the command with your user `gh` auth.

## Key paths

| Path | Role |
|---|---|
| `src/middleware.ts` | CF geo + regulated stamp |
| `src/config/compliance.ts` | Content bans, name filter, regulated list |
| `src/config/siteConfig.ts` | Brand + pricing SKUs; NOWPayments default CTA |
| `src/components/checkout/CheckoutCta.tsx` | Live CTA; Fanvue gated by `FANVUE_CHECKOUT_APPROVED` |
| `migrations/001_init.sql` | Neutral schema (no gifting) |
| `src/lib/audioSpliceEngine.ts` | Web Audio splice scheduler |
| `src/lib/bunnySigner.ts` | Bunny directory token stubs |
| `src/app/api/webhooks/fanvue` | Probe then `X-Fanvue-Signature` |
| `src/app/api/webhooks/nowpayments` | IPN verify |
| `content/scripts/` | Dialogue JSON (`.cursorignore`) |
