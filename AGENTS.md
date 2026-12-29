# Norys (roctuneweb) - Agent Guide

**Norys** (norys.lol) is an AI roleplay/chat app: character cards, personas, streaming multi-character roleplay, auto memory extraction, and paid tiers. Two platforms in this repo: **Next.js web** (`src/`) and an **Expo React Native app** (`mobile/`, branch `feat/mobile-app`, phases 1–8 done — see `mobile/AGENTS.md` + `mobile/HANDOFF.md`).

> Last verified against the working tree: 2026-12-27. If you find a drift between this doc and the code, code wins — fix this doc.

---

## ⚠️ Legacy / dead artifacts (do NOT use)

The repo still contains leftover files from the old Firebase era. Nothing in `src/` imports Firebase anymore.

| Artifact | Status |
| --- | --- |
| `firebase.json`, `firestore.rules`, `firestore.indexes.json` | Dead. Old Firestore config. Do not deploy with them. |
| `src/lib/firebase/` | **Does not exist anymore.** Any doc mentioning it is stale. |
| `UTILITY_MODEL_CASCADE` in `src/lib/llm/config.ts` | Dead export. Nobody imports it. (Planned cleanup: delete.) |
| `.env` examples referencing `FIREBASE_*` | Stale; real env vars listed below. |

Real backend: **self-hosted Appwrite** (TablesDB + Auth + Realtime), infra at `192.168.1.9` (docker), Google OAuth traffic goes through a WARP tunnel (see `ERROR_CODES.md`).

---

## Platform

### Web (Next.js 15)

- Next.js ^15.2, React 19, TypeScript (strict), Tailwind CSS 3, App Router.
- Key deps: `appwrite` ^30, `motion` (framer), `@number-flow/react`, `lucide-react`, `qrcode`, shadcn-style primitives in `src/components/ui/`.
- No test runner config; one test file on `node:test`.

```bash
npm run dev        # localhost:3000
npm run build
npm start
npm run lint
npm run typecheck  # tsc --noEmit
node --test tests/ # tiers test (uses module.registerHooks, needs Node >= 22.15)
```

No CI/CD in-repo (no `.github/workflows`). Deployment is manual on the app host; Appwrite runs in docker on `192.168.1.9`.

---

## Data layer: Appwrite TablesDB

All client access goes through `src/lib/appwrite/`:

- `client.ts` — browser `Client`/`Account`/`TablesDB`/`Realtime` singletons; `isAppwriteConfigured()`; auth providers: **anonymous**, **email/password**, **Google OAuth**. `AppUser` shape has `provider: "anonymous" | "google" | "email"`.
- `server.ts` — admin REST + **JWT verification**: client calls `account.createJWT()` and sends `Authorization: Bearer <jwt>`; server verifies via `X-Appwrite-JWT` and exposes `extractBearerJwt` / `verifyAppwriteJwtUser`.
- `tables.ts` — table ids: `settings`, `presets`, `characters`, `personas`, `chats`, `messages`, `memories`, `entitlements`, `payments` (+ `waitlist`, used ad-hoc via REST in the waitlist route).
- `schema.ts` (~1.7k lines) — the whole typed CRUD + realtime layer: `SCHEMA_CONFIG`-style row mapping, clamped writers, per-row permissions scoped to owner (`user:{uid}`), `subscribeCharacters/Personas/Chats/Presets/Settings/Memories`, `subscribeMessageRealtime`, `fetchMessagePage` / `fetchMessagesUpToOrder` (paginated history), `upsertUserSettings`, `saveCharacterCard`, swipe JSON (de)serialization, etc.

Domain types (in `schema.ts`): `UserSettings`, `ApiPreset` (baseUrl/apiKey/modelId/samplers — legacy preset shape; chat generation does NOT trust client keys, see LLM), `CharacterCard` (cardType CHARACTER|SCENARIO, personality, backstory, appearance, scenario, firstMessage, exampleDialogues, customRules, sideCharacters/NPCs, avatarType DRAWABLE|BASE64|INITIALS + color), `UserPersona`, `ChatSession` (per-chat overrides incl. styleOverride + sampler overrides + authorsNote + memorySummary + liveState), `ChatMessage` (swipes[], activeSwipeIndex, role, order), `ChatMemory`.

Realtime pattern: `subscribeTable()` wraps Appwrite Realtime channels + a local `notifyTable()` bus (write-your-own-invalidation), so optimistic writes reflect without waiting for the WS echo.

---

## LLM layer

**Provider: OpenRouter** (`https://openrouter.ai/api/v1`). The Rase+ API mentioned in old docs is gone. Server headers set `HTTP-Referer: https://norys.lol`, `X-Title: Norys`. API key env: `OPENROUTER_API_KEY` (server-only; never ship keys to the client, and user-supplied preset keys are not used for generation anymore).

### Models actually in use

| Purpose | Model | Where |
| --- | --- | --- |
| Chat — free & kohai | `deepseek/deepseek-v4.1-flash-1214:floor` | `TIER_POLICIES` |
| Chat — shinobi | `z-ai/glm-5.3-flash:floor` + reasoning `{enabled, effort:low, exclude:true}` | `TIER_POLICIES` |
| Utility (everything non-chat) | `deepseek/deepseek-v4.1-flash-1214:floor`, reasoning OFF, temp 0.15, no fallback, returns `null` on any failure | `src/lib/llm/utility-client.ts` (`UTILITY_LLM_MODEL_ID`) |

`UTILITY_MODEL_CASCADE` (gemma/qwen names) is **not used anywhere**. Per-model provider routing lives in `getProviderRoutingForModel()`.

### Server API routes (all under auth, see Tiers)

| Route | Function |
| --- | --- |
| `POST /api/llm/chat` (+`/generate` alias) | Main streaming chat proxy → OpenRouter SSE; consumes quota; tier enforcement applied server-side |
| `POST /api/llm/summarize` | History summarization (utility model) |
| `POST /api/llm/extract-memory` | Memory extraction (utility model) |
| `POST /api/llm/sync-memory` | Combined memory + LiveMind state sync; tier-gated pinned mutations |
| `POST /api/llm/generate-persona` | Idea → full persona JSON (utility model, jsonMode + JSON repair parsing) |
| `GET /api/llm/models` | Model list |
| `POST /api/llm/benchmark` | Endpoint health check |
| `POST /api/chats/fork`, `POST /api/chats/delete` | Chat fork / cascade delete |
| `GET/POST /api/account/tier` | Tier snapshot for client UI |
| `/api/payments/create|status|callback|verify-crypto` | Payments (see below) |
| `POST /api/waitlist` | Landing waitlist emails → Appwrite `waitlist` table (public, rate-limited) |

### Prompt engineering (`src/lib/llm/config.ts`, ~1.9k lines)

- `LLM_CONFIG` default model = shinobi model; kept as shared constants source.
- Writing styles: `GROUNDED_MODERN`, `CINEMATIC`, `CUSTOM` (`WRITING_STYLE_PROMPTS`, `WRITING_STYLE_LABELS`). Prompts contain the 18+ adult-fiction framing block and group-scene formatting rules (`Name:` line prefixes + `Narrator:` lines).
- `{{char}}` / `{{user}}` placeholder substitution across card fields (`substitutePlaceholders`).
- Reply-length instructions: SHORT/MEDIUM/FULL + separate GROUP variants — `enforceChatRequestForTier` rewrites these per tier and clamps samplers/maxTokens/messages; it's the single choke point that makes tier limits real.
- `normalizeRoleplayAsterisks()` fixes model formatting (`She smiles."ok?"` → `*She smiles.* "ok?"`).
- **LiveMind** state (`LiveMindState`, `parse/serialize/formatLiveMindForPrompt`): per-character mental model synced post-chat by `/api/llm/sync-memory`, surfaced in the Inspector; max 6 side characters (`normalizeNpcProfiles`).
- `estimateTokens()` heuristic drives context budgeting; `DEFAULT_SAMPLERS` (temp, minP, topP, repetitionPenalty, maxTokens, contextLimit 24576).
- `ChatBubbleSegment` parsing + speaker theming in `src/lib/chat/speakerColors.ts` and NPC avatars in `src/lib/chat/npcAvatars.ts` (shared by web rendering & export).

---

## Tiers, quota, entitlements

`src/lib/tiers/config.ts` — `TIER_POLICIES` is the source of truth, server-authoritative. Three tiers: **free / kohai / shinobi**.

| Policy | free | kohai ($3.99 intro / $4.99) | shinobi ($12.99 / $14.99) |
| --- | --- | --- | --- |
| model | deepseek flash | deepseek flash | glm-5.3-flash + reasoning |
| contextLimit | 4 096 | 12 288 | 32 768 |
| dailyMessageLimit | 35 | 100 | 256 (hidden fair-use, `showUnlimited: true`) |
| rateLimitPerMinute | – | – | 12 |
| replyLength | short only | medium | short/medium/full |
| maxReplyTokens | 280 | 520 | 4096 |
| Inspector / memory | ✗ | ✓ (20 pinned) | ✓ (unlimited pinned) |
| custom system prompt, advanced samplers | ✗ | ✗ | ✓ |

Mechanics (`src/lib/tiers/server.ts`):
- `entitlements` table row per uid (`getOrInitEntitlement`), `tier` + `tierExpiresAt`; `resolveEffectiveTier()` downgrades to free on expiry; `computeGrantExpiry()` extends from remaining time.
- `checkAndConsumeChatQuota(uid)` — daily counter (UTC day string) + in-memory sliding-window rate limiter for shinobi (`pruneShinobiRates`). ⚠️ In-memory: resets on restart, not shared across instances.
- `UNLIMITED_OWNER_UIDS` in `tiers/config.ts` hardcodes owner uid(s) to unlimited — keep in mind when testing as owner.
- `getUserTierSnapshot()` returns `UserTierSnapshot` incl. `limits` snapshot for UI gating; UI never decides limits, only renders them.
- `requireAuthenticatedUser/Uid(req)` — every LLM/chat/account route starts with this. Auth = `Bearer <Appwrite JWT>` from `account.createJWT()` on the client. **This is already mobile-friendly.**

`ERROR_CODES.md` maps all `NOR-xxx` user-facing codes (36 in `src/lib/errors.ts`, incl. NOR-1xx auth/runbook entries referencing `docker logs appwrite` on 192.168.1.9 and WARP). New user-facing failures need a code + friendly message; raw details only to console `[Norys NOR-xxx]`.

---

## Payments (web-only, stays web-only for now)

`src/lib/payments/`:
- Plans (`config.ts`, server-authoritative — never trust client price/tier): `kohai_30`, `kohai_90`, `shinobi_30` (30/90-day durations, intro vs regular USD).
- Methods: **card** via card2crypto-hosted checkout (`CARD_GATEWAY_BASE_URL`, default `https://api.card2crypto.org`) and **crypto USDC** on **Polygon** (native USDC) and **Base** (native + bridged USDC.e; contract allowlists in `USDC_NETWORKS`).
- Flow: `create` (order row in `payments` table, checkout URL / on-chain address-in) → user pays → `callback` route with `?orderId&secret=` (`PAYMENT_CALLBACK_SECRET`) or manual `verify-crypto` (on-chain scan with `qrcode` shown for the wallet address) → `grantTier()` → `status` polls.
- `src/lib/audio/paymentSounds.ts` — tiny WebAudio taps/chimes on the checkout UI (unlock on first gesture).

**Rule:** any pricing/tier change = update `PAYMENT_PLANS` + `TIER_POLICIES` together; client gets snapshots only.

---

## UI / design language

The whole product is styled like an **iOS-dark system app** (despite "Norys/ninja" branding):

- Palette (`tailwind.config.ts`): `obsidian` 950-500 (pure black → `#1C1C1E` → `#2C2C2E` surfaces), `alabaster` text (`#FFF` / `#EBEBF5` / `#A1A1AA` / `#8E8E93`), accent `amberaccent` is actually **Apple system blue `#0A84FF`** (300/400/500 tints) — name is historical, value is blue.
- Fonts (`layout.tsx`): Plus Jakarta Sans (`--font-sans`, UI), **Lora serif (`--font-serif`, story/roleplay prose)**, JetBrains Mono (`--font-mono`, counters/quota).
- Motion: iOS spring curves as CSS vars (`--ios-spring: cubic-bezier(0.32,0.72,0,1)` etc.) and ~40 `ios-*` utility classes in `globals.css` (glass panels/bars/popovers, drawer-left/right, bubble/dialogue-bubble-in, action-in, quota-tick...). Use these instead of inventing new animations inside the app shell.
- Components: `IosSegmentedControl`, `IosConfirmDialog`, `ios-row-press`, NumberFlow animated counters, AvatarBadge (drawable/base64/initials, color hex resolution).
- Landing (`/about` → `AboutExperience`): separate marketing language — CinematicHero, ScrollCinemaTheatre, WaveStoryCinema, StoryWorldsAndFinale, big custom canvas backgrounds (`RainWindowCanvas`, `FooterAuroraCanvas`, `StoryLightFieldCanvas`, `ui/orbit-cards-hero`, `ui/card-deal`, `ui/scroll-gradient-reveal`) + waitlist modal. This surface is decorative-only; don't reuse app-shell iOS idioms there or vice versa.

### App shell

`DashboardShell` owns client-side tabs (`ActiveTab`): **chat · chats · discover · studio (Characters) · personas · account**, sidebar on desktop + hamburger on mobile-web. Auth via `AuthGate`. Views: `ChatView` (~100KB monolith — streaming, swipes left/right, regenerate/continue, fork, memory UI, composer), `ChatsView`, `DiscoverView` + `lib/discover/catalog.ts` (**28 curated 18+ starter scenarios**, 12 categories: Girls Night, Group, Roommates, Slice of Life, Comedy, Drama, Fantasy, Sci-Fi, Mystery, Workplace...), `StudioView` + `CardEditorModal` (character CRUD incl. NPC editor), `PersonasView` + `PersonaPickerPopover`, `InspectorPanel` (~96KB, shinobi-only; tabs Memory/Characters/Style; quota meter + upgrade CTA), `AccountView` (profile, Google linking, tier snapshot), `SubscribeView`/`TierUpgradeModal`/`PaymentCheckoutPanel` (web-only money UI).

⚠️ `ChatView` and `InspectorPanel` are huge single files — extract subcomponents when touching them; don't grow them further.

Chat rendering: `ChatMessageSegments` (speaker-colored bubbles, NPC avatars, inline dialogue highlight) shared with `lib/export/chatExport.ts` (txt/HTML export, date-tagged, speaker styles).

---

## Environment variables (real list)

```bash
# Appwrite (client+baked into bundle, project id is public)
NEXT_PUBLIC_APPWRITE_ENDPOINT=
NEXT_PUBLIC_APPWRITE_PROJECT_ID=
NEXT_PUBLIC_APPWRITE_DATABASE_ID=rocturne      # default in client.ts
NEXT_PUBLIC_APP_URL=https://norys.lol

# Server-only secrets
APPWRITE_API_KEY=                # admin REST (server.ts, waitlist)
OPENROUTER_API_KEY=              # all LLM calls
PAYMENT_CALLBACK_SECRET=         # payment callback
MERCHANT_WALLET_ADDRESS=         # USDC receive address (polygon+base)
CARD_GATEWAY_BASE_URL=           # default https://api.card2crypto.org
```

There is no checked-in `.env.example`; keep this list in sync here when adding vars. **Never log secret values.**

---

## Gotchas

1. **JWT flow**: client mints `account.createJWT()` (short-lived) per request as Bearer — if you add routes, use `requireAuthenticatedUid(req)`; there are no cookies/sessions on API routes.
2. **Tier truth is server-side.** `enforceChatRequestForTier` rewrites prompt/samplers/model; snapshots only inform the UI. A client hack cannot upgrade you.
3. Utility LLM returns `null` silently on failure — callers must handle "no memory extracted / no persona generated" gracefully (that's intentional degradation, not a bug to "fix" by throwing).
4. `UNLIMITED_OWNER_UIDS` gives the owner unlimited quota — daily-limit testing needs a non-owner account.
5. Rate limiting is per-process in-memory. Multiple Next.js instances ⇒ multiply limits.
6. Message history is paginated (`fetchMessagePage`); don't add whole-collection loads for chats — `messages` grows fast.
7. Swipes are stored as JSON string on the message row (`parseSwipesJson` clamps). Keep ChatView's debounced swipe-save (timers ref) intact.
8. Payment verification must stay server-side (`verify.ts` scans on-chain; callback compares against `PAYMENT_PLANS` amounts). Never grant from client payloads.
9. `node --test tests/tiers.test.mjs` needs Node ≥ 22.15 (`module.registerHooks`); on older Node it skips via feature-check — don't "fix" that guard.
10. Firestore/firebase config files are dead weight (kept for reference); ignore, and never "restore" Firebase imports.

---

## Testing

Before declaring done: `npm run lint && npm run typecheck && node --test tests/`. No component tests exist; UI changes are verified manually (`npm run dev`, logged-in desktop + narrow viewport, since the shell is responsive).

---

## Mobile app (implemented on `feat/mobile-app` — plan-of-record kept below)

The Expo app lives in `mobile/` (SDK 58, expo-router, TS strict). **Status 2026-12-28 21:52: nonstop UI rounds authorized until the owner returns — chain rounds, don't leave a dev server running; real-device smoke test is owner's gate #1 (`mobile/HANDOFF.md` §STATUS).** Run it: `cd mobile && npm install && npm run start:lan`, then Expo Go on the phone (same Wi-Fi; `--tunnel` if isolated). It shares the same Appwrite project/tables and calls `/api/llm/*` with a Bearer Appwrite JWT (SecureStore-backed session shim in `mobile/src/lib/appwrite/client.ts`); design system in `mobile/src/ui/`, state in `mobile/src/state/AppContext.tsx`. Server-side shinobi grant for signed-in mobile users: `NORYS_MOBILE_TIER_GRANT=1` (default off) in web env — see `src/lib/tiers/server.ts`; the `X-Norys-Client: expo` signal is spoofable by design and documented. Prompt parity check: `node mobile/scripts/prompt-parity.mjs`. Full status/gaps: `mobile/HANDOFF.md`.

Original plan notes:
- Stack: **Expo (SDK 58+) + expo-router + TypeScript**, reuse the `appwrite` JS SDK and eventually port `src/lib/appwrite/schema.ts` (framework-agnostic).
- Backend: same Appwrite project/tables → sessions sync for free; Appwrite Realtime works in RN.
- LLM: reuse this web app's `/api/llm/*` as the API (Bearer JWT already supported — no cookie work needed). Add CORS for the Expo origin/scheme. Never embed `OPENROUTER_API_KEY`.
- **Payments: none in-app at launch.** Signed-in mobile users get the top tier (**shinobi**) granted **server-side** — implement as a flag inside `getUserTierSnapshot`/`resolveEffectiveTier` keyed by a trusted mobile signal (e.g. verified header or separate Appwrite project/platform claim). Client must not self-declare "I'm mobile". Buying stays on web (norys.lol), where Play billing policy is not triggered.
- v1 scope: auth (anon/email/google) + chat (swipes/regenerate/fork) + discover catalog + characters + personas. Inspector/LiveMind/export = v2.
- Don't port `ChatView.tsx` 1:1 — split chat UI into shared subcomponents first or it won't fit RN primitives.
- Before adding any Expo/native API, check the pinned SDK docs (`https://docs.expo.dev/versions/v<sdk>.0.0/`); `ios/`/`android/` are CNG-generated, configure via `app.json` + plugins.

---

## Common tasks

- **Add/adjust a tier feature**: `TIER_POLICIES` (policy field) → `enforceChatRequestForTier` (server enforcement) → `TierLimitsSnapshot`/UI gating. All three, always.
- **Add an LLM route**: copy an existing route shape: `requireAuthenticatedUid` → quota/tier check → OpenRouter or `callUtilityLLM` → SSE or JSON → `NOR-xxx` error on failure.
- **Add an Appwrite table**: id in `tables.ts` → row permissions owner-only in `schema.ts` writer + subscribe fn → register in UI subscription fan-out.
- **Add a Discover scenario**: append `DiscoverEntry` in `lib/discover/catalog.ts` (keep `adult 18+`, voice-contrast, clean multi-char dynamics).
- **User-facing errors**: pick/define a `NOR-xxx` in `src/lib/errors.ts` + document in `ERROR_CODES.md`.

## Resources

- Next.js: https://nextjs.org/docs
- Appwrite TablesDB + Realtime (JS SDK v30): https://appwrite.io/docs
- OpenRouter: https://openrouter.ai/docs
- Expo (when mobile starts): https://docs.expo.dev/versions/v58.0.0/
