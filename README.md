# afterhours-engine

Compliance-hardened Next.js scaffold for **Hush 412** / **Room 412** / **Elena**.

This is a **new** engine repo. It is separate from `wardeagle100/AfterHours` (reference only) and must **not** touch `wardeagle100/AmazingBot`.

## Stack

- Next.js App Router + TypeScript
- Postgres (`migrations/001`→`008`; `007` = tease meters + funnel_events; `008` = 2fans orders + webhook dedupe)
- Bunny CDN Advanced Token Auth (path-based HLS directory tokens)
- Fanvue Experiences + OAuth 2.0 Creator Payments (no Checkout Links)
- NOWPayments IPN
- Custom Fantasy Director (credits + FLUX.1-schnell / Wan 2.2 / grok storyboard + RunPod HMAC webhooks)
- Intertwined Roleplay backend (personas + turn meter + voice_note HMAC)
- Unified frontend: EpisodePlayer (hls.js 1.7.4) + PaywallModal + RoleplayDrawer + FantasyDirectorDrawer
- Geo middleware (Cloudflare + Vercel headers); 27 US states + GB

## Hard locks (baked in)

See `src/config/compliance.ts` and `src/config/siteConfig.ts`:

- Zero real-person likenesses / LoRAs / celebs; Elena 100% fictional; characters 25+
- Consensual romantic-erotic POV only; banned acts + name blocklist
- US-first; regulated **GB** + 27 US states stamped in middleware
- Public free = 2-min R-rated intro; **$7.99 2fans card checkout = default CTA** (NOWPayments hidden); $7.99 Fanvue Experiences
- Fanvue Checkout Links **removed** — OAuth scopes `read:self read:creator read:experience`
- Crypto unlock requires `age_verified`; 18+ clickwrap before explicit nodes
- Compliance bar + Terms / AI & 2257 drawers; business entity / custodian rows render only when `NEXT_PUBLIC_BUSINESS_ENTITY_NAME` / `NEXT_PUBLIC_REGISTERED_AGENT_ADDRESS` / `NEXT_PUBLIC_CUSTODIAN_*` are set
- Zero gov-ID / PII retention (only `age_verified` + `age_verification_provider`)

## Scripts

```bash
npm install
npm test
npm run build
npm run db:migrate   # requires DATABASE_URL
npm run dev
```

## Key paths

| Path | Role |
|---|---|
| `src/middleware.ts` | CF + Vercel geo + regulated stamp |
| `src/config/compliance.ts` | Content bans, name filter, 27-state + GB list |
| `src/config/siteConfig.ts` | Brand + pricing; Fanvue Experiences (no Checkout Links) |
| `src/components/checkout/CheckoutCta.tsx` | Fanvue Experiences (NOWPayments hidden; blocked for US owners) |
| `src/components/checkout/TwoFansCheckout.tsx` | 2fans $7.99 guest card CTA + "I've Paid" order polling |
| `src/app/api/checkout/2fans/**` | GET/POST redirect to 2fans (`?m=<32-hex session>`) + `/verify` order lookup |
| `src/app/api/webhooks/2fans/route.ts` | Signed webhook (`drop.paid` grant, `drop.refunded` revoke); 503 until `TWOFANS_WEBHOOK_SECRET` set |
| `src/config/legalCopy.ts` | hush412.com compliance bar text + AI/2257, Billing, Terms, Privacy drawers |
| `src/components/compliance/{SiteFooter,ComplianceBar,LegalDrawer}.tsx` | Compact 18+/AI/2257 bar + legal drawers (no placeholder text) |
| `src/components/stage/*` | Fixed Velvet Noir stage: backlit silhouette, embers, voice aura |
| `src/components/compliance/StateHealthNotices.tsx` | AL HB164 19px + SAMHSA, rendered for regulated geos only; TX behind flag |
| `src/lib/bunnySigner.ts` | Path-based Bunny HLS directory tokens |
| `src/lib/fanvueAuth.ts` | OAuth 2.0 auth-code + PKCE |
| `src/lib/fanvueExperienceBridge.ts` | purchase-request postMessage (UI-only result) |
| `src/app/api/auth/fanvue` | OAuth start + callback |
| `src/app/api/webhooks/fanvue` | Raw body, probe, t/v0 multi-MAC, grant/revoke |
| `migrations/002_compliance_and_fanvue_patch.sql` | fanvue UUIDs, webhook_events, no checkout URL |
| `migrations/003_seed_room412_ep1.sql` | Room 412 Ep1 upsert + scene graph + splice cues + name_audio_cache fallbacks |
| `migrations/004_custom_fantasy_director.sql` | story_episodes custom/owner/published + credit wallets/ledger + fantasy_jobs/scenes |
| `migrations/005_intertwined_roleplay.sql` | active_persona / memory_summary / turns + roleplay_messages |
| `src/lib/fantasyDirector.ts` | HARD_BLOCK_PATTERNS + buildFantasyStoryboard (elena_ah_v1) |
| `src/lib/roleplayEngine.ts` | Personas, compliance 422, age-gate 403, turn meter, voice_note HMAC, distill |
| `src/lib/credits.ts` | reserveCredits / refundCredits / grantCredits |
| `src/app/api/fantasy/storyboard` | 2-credit storyboard (refund on reject) |
| `src/app/api/fantasy/from-roleplay` | Distill last 8 roleplay msgs → shared 2-credit storyboard |
| `src/app/api/fantasy/[jobId]/animate` | 8-credit animate (`awaiting_approval` only) |
| `src/app/api/roleplay/turn\|history\|persona` | Intertwined Roleplay API |
| `src/app/api/playback/session\|episode\|choice` | Anonymous session + signed HLS graph + choice advance |
| `src/app/api/fantasy/[jobId]/status` | Fantasy job polling for drawers |
| `src/components/player/EpisodePlayer.tsx` | Cinema HLS player (no native controls) + end-choice sheet + rain loop |
| `src/components/player/PaywallModal.tsx` | Clickwrap / age-gate / entitlement + Phone tease unlock |
| `src/components/roleplay/RoleplayDrawer.tsx` | Room 412 Phone + 3-turn tease cliffhanger + voice note affordance |
| `src/lib/funnelAnalytics.ts` | `name_preview_played` / `ep1_choice_clicked` / `turn_3_paywall_hit` / `checkout_completed` |
| `src/app/api/roleplay/tease` | Grant 3 free turns after Episode 1 name-say |
| `migrations/007_tease_and_funnel.sql` | tease_granted + funnel_events (no PII) |
| `migrations/008_2fans_checkout.sql` | twofans_orders + twofans_webhook_events + `checkout_initiated` + entitlements source `2fans` |
| `src/components/fantasy/FantasyDirectorDrawer.tsx` | Storyboard + from-roleplay + status poll |
| `src/app/api/webhooks/runpod` | HMAC `sig` callback; storyboard/animate/voice_note; refund on GPU fail |
| `workers/runpod_fantasy/handler.py` | FLUX schnell + Qwen3-TTS + Wan animate + Bunny HLS |
