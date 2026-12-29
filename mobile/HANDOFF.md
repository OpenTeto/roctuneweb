# Norys Mobile — Handoff (Phases 1–9)

## Chat parity round 5 — title actions + regenerate indicator 2026-12-28

- Chat header title now opens a native sheet with **Rename chat** / **Delete chat** (mirrors web `ChatView`'s session menu). The header keeps the avatar tap for the Characters tab; tapping the name/title (or its `…` affordance) opens the sheet. Rename uses the existing `TextPromptModal` + `AppContext.renameChat` (empty/unchanged input is a no-op, writes through `updateChatMetadata`); errors surface in the chat error notice. Delete uses the web confirmation copy ("This will permanently remove “title” and all its messages."), calls the existing `deleteChats([id])`, then `router.back()` — same as web's delete-then-leave behaviour. Both actions are disabled while a generation is streaming. Still not ported from the web session menu: inline title editing, the per-character session switcher list, and "New chat with X" shortcut.
- Regenerate/continue now render **on the target assistant row** instead of only the detached bottom bubble: `completeLast` tracks `streamTarget {id, mode}` and the row swaps its segments for the streaming text (regenerate replaces, continue appends deduped text) with the accent caret; before the first token it shows the shared `ActivityIndicator` inline state, matching the normal send path. The detached stream/typing bubble is hidden whenever a row owns the stream. Edit-and-resend "Save & Regenerate" reuses the same path (targets the following assistant row, or appends a new row via `mode="new"`, which still uses the detached bubble since there is no row yet). The row is not removed for regenerate (web returns `null` for the target row) — instead it streams in place, which avoids a list jump on mobile.
- Deferred web-only chat flows (intentionally not ported, no mobile route/hook exists yet):
  - **Inspire directives** — web generates prompt directives via `/api/llm/inspire` and applies them to the composer/draft; mobile's composer has no directive bar or route, and it is a creative-assist feature rather than core send/regenerate parity. Skipped until a composer-directive design exists.
  - **Recreate-at** — web's per-message "Recreate AI response" rewinds the chat at an order index and regenerates from there; mobile already offers regenerate on the last assistant message and per-message Fork, and a destructive rewind needs a dedicated confirmation/rewind UI before an index-based rewrite is safe. Skipped this round.
  - **Memory-sync triggers** — web auto-runs memory sync every few turns and after edit-regenerate; mobile exposes manual sync from the Inspector (`syncMemory` → `/api/llm/sync-memory`) but no background trigger, because auto sync during streaming would interleave with the SSE stream and has no offline handling. Kept manual.
- Static verification: `npx tsc --noEmit` and `npx expo lint` pass with zero warnings before each of the two code commits. No device test run.

## Chat parity round 4 — edit & resend + audit leftovers 2026-12-28

- Edit-and-resend is live in the chat message row (`src/app/chat/[id].tsx`). Any message row's action sheet now offers **Edit**; the bubble swaps for a multiline input with Cancel / Save (assistant) or Cancel / Save only / Save & Regenerate (user), mirroring web `ChatView.handleSaveEdit`.
- Save writes through `updateMessageSwipes` (current swipe replaced with the trimmed text, active index preserved, chat `lastMessagePreview` updated only when the row is the last message) with optimistic UI + rollback and an error notice on failure. Save & Regenerate rebuilds `historyUpToEdited` from prior rows with `orderIndex > chat.summaryUpToOrder` plus the edited user text, then reuses the existing `/api/llm/chat` SSE flow: `regenerate` on the following assistant row (new swipe) or `new` (append assistant at `orderIndex + 1`) when there is no assistant reply after it. Web deletes no tables here; neither does mobile.
- Audit leftovers fixed (3): empty-chat state matching web ("Begin your scene with {name}" + single-space hint) shown when no rows and idle; composer now sits inside the bottom safe-area inset (`useSafeAreaInsets`); list uses `keyboardDismissMode="interactive"` + `keyboardShouldPersistTaps="handled"` so actions stay tappable while the keyboard is up. Added success haptic on Copy and selection haptic on saving an edit.
- Skipped: swapping message row for inline typing indicator during regenerate (current stream bubble already covers it), auto-memory-sync every 4 turns and auto-summary after edit-regenerate, header session switcher/rename/delete-chat (still round 3 leftovers), web's `inspire` and "recreate at" flows.
- Static verification: `npx tsc --noEmit` and `npx expo lint` pass with zero warnings. No device test run.

## Chat parity round 2 — composer + message actions 2026-12-28

- Composer now uses the shared compose max-height token, multiline text entry, live mono character count, compact persona/preset selectors, a disabled send state, and an in-stream stop control that aborts the active request.
- Message rows expose a visible action menu as well as long-press, with copy, pin/unpin, fork, last-assistant regenerate/continue, and single-message delete. Swipe alternatives have visible previous/next chevrons and a compact active-index counter while retaining the horizontal PanResponder.
- Edit-and-resend is intentionally not exposed: mobile has no message-edit route/flow. Delete removes only the selected row; it does not silently rewind subsequent messages.
- Static verification: `npx tsc --noEmit` and `npx expo lint` (zero warnings). No device tests run.

## Chat parity round 1 2026-12-28

- Added a native message-segment renderer using the shared `splitIntoChatSegments` parser: user/assistant dialogue bubbles, italic action beats, quoted dialogue emphasis, inline bold, tappable URLs, speaker-colored NPC labels/chips and optional side-character avatar images. Main assistant labels, token/time metadata, tail radii and message width now follow the web hierarchy more closely.
- Added stick-to-bottom behavior while the reader is near the latest message and a “↓ Latest” pill when they scroll away. Existing streamed text continues to update incrementally with its caret/initial activity indicator.
- Static gates: `npx tsc --noEmit` and `npx expo lint` pass with zero warnings. No device test was run.
- Remaining parity: web's more nuanced narrator/NPC action grouping, Markdown code/blockquote blocks, and avatar-aligned multi-turn assistant flow are not fully represented in this first slice; RN platform behavior still needs the owner's device smoke test.

## UI dev round 5 2026-12-28
- Root stack keeps the iOS rightward push, enables the native back gesture, disables large titles/shadows, and paints routes with the dark token background to prevent a white flash.
- Shared `Sheet` now uses the centralized `motion.spring` token. Tabs already use token-based muted inactive tint; no extra selection haptic was added because tabPress cannot reliably distinguish a user tap from programmatic navigation.
- Limit: current Expo Router tree has no character-detail route; the create/pick-character and prompt modals remain native Modal presentations (slide/fade), with existing backdrop/request-close dismissal. No device gesture verification was run.

Phases 1–9 are implemented on `feat/mobile-app`. `npx tsc --noEmit` and Expo lint pass in `mobile/`. Native device smoke testing is still needed. Phase 9 adds swipe alternatives, regenerate/continue, and fork-from-message, matching the web message-row semantics.

---

## 1. Exact commands run

```bash
# Scaffold (done at the very start of the work, Expo SDK 58)
cd /home/hamza/agent-workspaces/wt-roctune-mobile
npx create-expo-app@latest mobile   # TypeScript + Expo Router template (SDK 58.1.5)
cd mobile
# Dependencies installed via expo's resolver during scaffold; the final set is in package.json:
#   appwrite@^30.1.0, expo-{blur,clipboard,constants,font,haptics,image,linear-gradient,
#   linking,network,router,secure-store,splash-screen,status-bar}, expo-google-fonts
#   (plus-jakarta-sans, lora, jetbrains-mono), @expo/vector-icons,
#   @react-native-async-storage/async-storage, react-native-{gesture-handler,reanimated,
#   safe-area-context,screens}, react-native-worklets, expo/fetch (built into expo)

# Verification after every phase
npx tsc --noEmit            # in mobile/

# Git (root repo)
git add .gitignore mobile && git commit -m "feat(mobile): phase 1 — …"
git add -A && git commit -m "feat(mobile): phase 2 — …"
git push -u origin feat/mobile-app
```

Commits:

| sha | message |
| --- | --- |
| `5a38b8c` | `feat(mobile): phase 1 — Expo SDK 58 scaffold, tokens, Appwrite RN client, ported data layer` |
| `6e1b28f` | `feat(mobile): phase 2 — auth flow, realtime AppContext, SSE port, CORS middleware` |
| `4074f9d` | `feat(mobile): phase 3 — reusable iOS-dark UI kit` |
| `dcfb657` | `feat(mobile): phase 4 — native tabs and streaming chat screens` |

Web repo changes (same branch, outside `mobile/`):
- `.gitignore`: added `/mobile/node_modules`, `/mobile/.expo`, `/mobile/dist`, `/mobile/web-build`,
  native artifacts, `/mobile/android`, `/mobile/ios`.
- `middleware.ts` (new, repo root): CORS for `/api/:path*` + 204 `OPTIONS` handling. Tier/auth
  logic untouched.

---

## 2. Final file tree of `mobile/` (excluding `node_modules`)

```
mobile/
  AGENTS.md                    # updated living doc for the mobile app (see §8)
  HANDOFF.md                   # this file
  .env.example                 # PUBLIC EXPO_PUBLIC_* vars only
  .gitignore
  app.json                     # Expo config: name Norys, scheme norys, dark, plugins
  package.json / package-lock.json
  tsconfig.json                # strict, paths @/* -> ./src/* (no baseUrl)
  assets/                      # icons/splash generated by create-expo-app
  src/
    config.ts                  # EXPO_PUBLIC_* reader, apiUrl(), isAppwriteConfigured()
    theme/
      tokens.ts                # colors, spacing, radii, typography, fontSize, lineHeight,
                               # motion, layout, IOS_EASING, avatarSwatches (mirrors web tailwind)
    lib/
      errors.ts                # NOR-xxx codes + PUBLIC_ERROR_MESSAGES, formatAuthError
      net.ts                   # expo-network + AppState connectivity watch
      avatar.ts                # swatch → gradient, initials, avatar image source
      schema.ts                # FULL port of web src/lib/appwrite/schema.ts (types + queries +
                               # realtime subscriptions + mutations)
      appwrite/
        client.ts              # RN port: SecureStore-backed localStorage shim, auth, JWT,
                               # fetchWithAppwriteAuth + fetchWithAppwriteAuthStream
        tables.ts              # table id constants (same as web)
      llm/
        config.ts              # FULL port of web src/lib/llm/config.ts (pure)
        sse.ts                 # port of consumeChatSSE
      tiers/
        config.ts              # port of web src/lib/tiers/config.ts (pure: policies, snapshots)
      chat/
        npcAvatars.ts          # port (canvas resize helper intentionally dropped)
        speakerColors.ts       # port
      discover/
        catalog.ts             # port of discover catalog
    state/
      AppContext.tsx           # AppProvider + useApp() — the data layer (see §7)
    screens/
      LoginScreen.tsx          # functional auth UI (Phase 3 will restyle)
    app/                       # Expo Router routes
      _layout.tsx              # fonts, splash, GestureHandlerRootView, SafeAreaProvider, AppProvider, Stack
      index.tsx                # boot spinner → LoginScreen (signedOut) → Redirect to /(tabs)/chats
      chat/[id].tsx            # PLACEHOLDER (chat screen is Phase 4)
      (tabs)/
        _layout.tsx            # 5 tabs: chats, discover, characters, personas, account
        chats.tsx              # PLACEHOLDER
        discover.tsx           # PLACEHOLDER
        characters.tsx         # PLACEHOLDER (web name: Studio)
        personas.tsx           # PLACEHOLDER
        account.tsx            # PLACEHOLDER
```

Parallel to web naming: web "Studio" is the Characters tab; web "Chat" tab is the pushed route
`/chat/[id]`; web "Chats" is the Chats tab.

---

## 3. Deviations from the original plan

1. **Appwrite SDK bridge instead of rewriting every call.** The Appwrite JS SDK v30 keeps the
   session in `window.localStorage` (`cookieFallback`) and sends it via `X-Fallback-Cookies`, and
   its realtime client also reads `window.localStorage.cookieFallback`. Rather than fork the SDK
   calls, `appwrite/client.ts` installs a synchronous `localStorage` shim on `globalThis.window`
   before first use, backed by an in-memory Map persisted to `expo-secure-store`. All web
   semantics (same headers, same flows) hold; `schema.ts` only needed its `fetch("/api/...")` +
   `getAppwriteJwt()` pairs replaced with `fetchWithAppwriteAuth(...)` and its `@/` imports
   rewritten to relative paths.
2. **Streaming uses `expo/fetch`, not global `fetch`.** React Native's polyfilled `fetch` has no
   streaming response body. `fetchWithAppwriteAuthStream()` in `appwrite/client.ts` swaps the
   global `fetch` for `expo/fetch` (a native implementation that returns a real
   `ReadableStream`). It is only used by the chat SSE path; normal API calls use the global fetch.
3. **`Google sign-in` is stubbed.** `isGoogleSignInAvailable()` returns `false`; the button in
   `LoginScreen.tsx` is disabled with the note `GOOGLE_SIGN_IN_WEB_ONLY_NOTE`. Reason: native
   Google OAuth needs a separate Android/iOS OAuth client ID + redirect scheme registered on the
   Appwrite console for a *native* Appwrite platform. Not done in these two phases.
4. **Guest sign-in is offered on mobile** (`signInAsGuest`) even though web `AuthGate` has no
   guest button. The Appwrite helper exists on web (`account.createAnonymousSession` support in
   `client.ts`, `isAnonymous` user type) so the mobile login exposes it as "Continue as guest".
   Remove it from `LoginScreen.tsx` if the product decision is email-only.
5. **Tier config was needed in Phase 2** because `AppContext` owns the tier snapshot + quota
   header application from web `DashboardShell`. Copied `src/lib/tiers/config.ts` (pure, no
   imports).
6. **`mobile/AGENTS.md`** was replaced/extended: original Expo template doc kept, project section
   appended at the end (see §8). The Expo "managed block" markers remain intact.
7. **`mobile/LICENSE`** was deleted (it was Expo's scaffold MIT license, not Norys').
8. **`tsconfig.json` `baseUrl` removed** (TS 6 deprecation error TS5101); `paths` works relative
   to the tsconfig dir in modern TS.
9. **`middleware.ts`** added at repo root rather than per-route CORS duplication. It reflects the
   request `Origin` (not `*`) and allows `Authorization, Content-Type, X-Appwrite-Project,
   X-Appwrite-Session`. No cookie credentials are allowed (`Access-Control-Allow-Credentials` not
   set) — auth is Bearer JWT only.

---

## 4. Known gaps / risks

- Phase 4 replaced tab/chat placeholders with native screens. Phase 9 adds alternative swipes, regenerate/continue, and message forks. Character editing/generation remains a later-phase gap. Discover can save/start catalog characters; Personas supports create/edit/delete/set active; Chats supports long-press rename/delete; Chat streams through the authenticated SSE endpoint.
- **Prompt parity is not automated**; see §11. Mobile uses the ported shared `buildPromptMessages` function.
- **Google sign-in** native OAuth (see §3.3).
- **OTA / EAS project id**: `app.json` has no `extra.eas.projectId` and no `owner`. `package.json`
  has an `update` script (`eas update …`) that will fail until a project is linked. Not stubbed
  in app code.
- **`expo-notifications`, payments, subscribe flow**: not touched (explicitly out of scope).
- **Streaming has not been exercised on a real device in this session.** The code compiles and
  mirrors web SSE parsing, but the `expo/fetch` streaming path is the single most likely place for
  a runtime surprise on Android/Hermes (e.g. `TextDecoder` availability — Hermes 0.88 has it;
  `performance.now` is guarded in `sse.ts`). Smoke-test it first on the Samsung A27.
- **Realtime reconnect**: see §6. Subscriptions are torn down and re-opened on foreground resume
  and on offline→online transitions; there is no exponential backoff of its own (the SDK's
  WebSocket handles retry within a live channel).
- **Animated splash**: `expo-splash-screen` is configured, but the app's `_layout.tsx` calls
  `preventAutoHideAsync` at module scope and hides after fonts load. On a cold start with no
  network, font loading uses bundled font files, so it is fine; no async font fetch.
- **`schema.ts` is a verbatim port** of a ~1700-line web module and therefore carries web quirks
  (e.g. `requireTablesDB()` throwing if Appwrite isn't configured). It is the single source of
  truth for all table reads/writes — do not add UI logic there.
- **`APPWRITE_DATABASE_ID` default**: `config.ts` defaults to `"rocturne"` if the env var is
  missing; web has the same id. Set `EXPO_PUBLIC_APPWRITE_DATABASE_ID=rocturne` in `.env`.

---

## 5. Session persistence approach (details)

Storage keys:

| Key | Where | Contents |
| --- | --- | --- |
| `cookieFallback` | in-memory `localStorage` shim (per SDK expectation) | JSON blob the SDK reads/writes |
| `norys.appwrite.session` | `expo-secure-store` (Keychain / Android Keystore) | the `cookieFallback` blob, when ≤ 1500 chars |
| `norys.appwrite.session.0` … `.N-1` | `expo-secure-store` | chunked blob when > 1500 chars |
| `norys.appwrite.session.count` | `expo-secure-store` | chunk count, when chunked |

Flow:
1. App start → `hydrateAppwriteStorage()` reads the SecureStore snapshot (chunked or single) and
   places it under `cookieFallback` in the shim's Map. This must happen **before** the first SDK
   call — `AppProvider` does this in its mount effect and `index.tsx` waits for `authStatus`.
2. Every SDK write to `window.localStorage` schedules a 60 ms debounced `writeSecureSnapshot()`.
3. Sign-in helpers (`signInAsGuest`, `signInWithEmail`, `createEmailAccount`) call
   `hydratePersistedCookieAfterWrite()` to flush immediately if the SDK just stored a session.
4. `signOutCurrentSession()` deletes the Appwrite session (`account.deleteSession({sessionId:
   "current"})`), clears the JWT cache, and wipes all SecureStore keys via `writeSecureSnapshot("")`.

The SDK also reads `window.localStorage.cookieFallback` inside its Realtime client when
connecting (`client.js` line ~282); the shim makes that work unchanged.

### JWT mint flow for `/api/llm/*` (and `/api/chats/*`, `/api/account/*`)

1. `getAppwriteJwt(force?)` → `account.createJWT()`, cached in memory for **10 minutes**
   (`{ token, expiresAt }`).
2. `fetchWithAppwriteAuth(path, init)` sends `Authorization: Bearer <jwt>`.
3. On **401**, it forces a fresh JWT (`getAppwriteJwt(true)`) and retries **once**.
4. The web routes verify the JWT with `verifyAppwriteJwtUser` (`src/lib/tiers/server.ts`) — the
   mobile app never sees `OPENROUTER_API_KEY` or `APPWRITE_API_KEY`.
5. `fetchWithAppwriteAuthStream` is the same, but with `expo/fetch` and its response cast to
   `Response` so `consumeChatSSE` (which needs `response.body.getReader()`) works.

Quota headers (`X-Norys-Tier`, `X-Norys-Daily-Count`, `X-Norys-Daily-Remaining`) are applied by
`AppContext.applyQuotaHeaders(headers)` after every successful `/api/llm/chat`.

---

## 6. Realtime reconnect behavior

- `schema.ts` `subscribeTable()` opens an Appwrite Realtime channel per table and re-fetches the
  table (debounced 50 ms) on every row event; it also listens on a local bus (`notifyTable`) for
  in-app writes.
- `AppContext` owns all five subscriptions (settings, presets, characters, personas, chats) and
  re-runs the subscription effect when **any** of these change:
  - `authStatus` / `user.uid` (sign in / switch account / sign out),
  - `online` (from `lib/net.ts`: `expo-network` probe every 15 s while foregrounded),
  - `resumeTick` (bumped by `AppState` `"active"`).
- When `online === false`, the effect returns early and leaves already-loaded data in state; the
  flip back to `online === true` re-runs it and re-fetches + re-subscribes everything.
- Each subscription's teardown unsubscribes the SDK channel and clears its debounce timer, so no
  leaks across sign-out/switch.

---

## 7. AppContext API surface (exact)

File: `mobile/src/state/AppContext.tsx`. Wrap the app in `<AppProvider>` (already done in
`src/app/_layout.tsx`). Read with `useApp()`.

```ts
export type AuthStatus = "booting" | "signedOut" | "signedIn";

export interface AppContextValue {
  // auth
  authStatus: AuthStatus;
  user: AppUser | null;
  authError: string | null;
  signInGuest: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;

  // connectivity
  online: boolean;

  // data
  settings: UserSettings | null;
  presets: ApiPreset[];
  characters: CharacterCard[];
  personas: UserPersona[];
  chats: ChatSession[];
  syncError: string | null;
  clearSyncError: () => void;
  dataReady: boolean;

  // derived
  myCharacters: CharacterCard[];
  publicCharacters: CharacterCard[];
  activePreset: ApiPreset | null;
  activePersona: UserPersona | null;
  selectedChatId: string | null;
  setSelectedChatId: (id: string | null) => void;
  activeChat: ChatSession | null;
  activeCharacter: CharacterCard | null;

  // tier
  tierSnapshot: UserTierSnapshot;   // from ../lib/tiers/config (DEFAULT_FREE_SNAPSHOT initially)
  tierLoading: boolean;
  refreshTier: () => Promise<void>;
  applyQuotaHeaders: (headers: Headers) => void;
  setTierSnapshot: (next: UserTierSnapshot) => void;

  // actions
  startChat: (character: CharacterCard, titleOverride?: string) => Promise<string>;
  updateSettings: (
    patch: Partial<Pick<UserSettings, "writingStyle" | "customSystemPrompt" | "activePersonaId">>
  ) => Promise<void>;
  updateSamplers: (patch: Partial<SamplerSettings>) => Promise<void>;
  deleteChats: (chatIds: string[]) => Promise<void>;
  renameChat: (chatId: string, title: string) => Promise<void>;
  saveCharacter: (input: CharacterCardInput, existingId?: string) => Promise<void>;
}

export function AppProvider(props: { children: React.ReactNode }): JSX.Element;
export function useApp(): AppContextValue;   // throws outside AppProvider
```

Imports you'll need alongside it: `type AppUser` from `../lib/appwrite/client`; data-model types
from `../lib/schema`; `SamplerSettings`, `UserTierSnapshot` from `../lib/tiers/config` /
`../lib/llm/config`.

**Not yet in AppContext** (the screens agent may add, mirroring web `DashboardShell` props):
`savePersona` / `deletePersona` / `deleteCharacterCard` wrappers, `generatePersona` /
memory-sync LLM actions, and a `useChatMessages(uid, chatId)` hook (web `ChatView` owns message
state; see `subscribeMessages` + `subscribeMessageRealtime` + `fetchMessagePage` in `schema.ts`).
Recommended: build a `useChatMessages(chatId)` hook and a `useChatStream()` hook on top of
`fetchWithAppwriteAuthStream("/api/llm/chat", …)` + `consumeChatSSE`.

---

## 8. Token location conventions for the design-system agent

- All design values live in **`mobile/src/theme/tokens.ts`** (already created, mirrors web
  `tailwind.config.ts` + `globals.css`):
  `colors`, `spacing` (`xxs/xs/sm/md/lg/xl/xxl/xxxl/huge`), `radii` (`row/input/bubble/
  bubbleTail/card/cardLarge/sheet/pill/full` — **note: no `sm`/`md` keys; use `row`/`card`**),
  `typography` (registered font family strings), `fontSize`, `lineHeight`, `motion` (damping/
  stiffness springs + timing ms), `layout` (screenPadding, tabBarHeight, headerHeight, avatarSm/
  Md/Lg, composeMaxHeight), `IOS_EASING`, `avatarSwatches`.
- Fonts are loaded once in `src/app/_layout.tsx` via `@expo-google-fonts/*`:
  Plus Jakarta Sans (sans), Lora (serif), JetBrains Mono (mono). Never reference a font family
  string that isn't in `typography`.
- Components belong in `mobile/src/components/` (does not exist yet — create it). Screens/routes
  stay in `mobile/src/app/`; non-route UI must not live there.
- Old web tokens you might be tempted to port: web CSS `--ios-spring`, `ios-*` classes →
  `motion.spring*` / `IOS_EASING` with Reanimated.

### Component inventory expected from the design-system + screens agent

Primitives (design system, Phase 3):
- `AvatarBadge` (gradient monogram / image, sizes sm/md/lg; use `lib/avatar.ts`)
- `Button` (primary/secondary/ghost/destructive, busy state, haptics via `expo-haptics`)
- `Input` / `TextField` (dark fill, focus ring, secure toggle)
- `SegmentedControl` (used by login mode switch, chat filters)
- `Sheet` / `Modal` (bottom sheet, backdrop, `expo-blur` optional)
- `Card` / `ListRow` (settings rows, chat rows, character cards)
- `EmptyState`, `ErrorNotice` (renders `PUBLIC_ERROR_MESSAGES`), `Spinner`
- `ScreenHeader` (safe-area aware; title + right actions)

Feature components (Phase 4):
- `ChatsScreen` (list of `chats`, search, group recent/by character, new-chat sheet,
  rename/delete, opens `/chat/[id]`)
- `ChatScreen` (message list via `subscribeMessages`/`subscribeMessageRealtime`, streaming
  composer, swipes, regenerate, continue, memory panel, persona picker, tier/quota UI,
  `ChatMessageSegments` port with speaker colors + NPC avatars)
- `DiscoverScreen` (uses `lib/discover/catalog.ts` + `DiscoverView` semantics: save public cards,
  start chat, open in Studio)
- `CharactersScreen` ("Studio": list `myCharacters`, `CardEditorModal` port with side
  characters + avatar picker via `expo-image-picker` + `expo-image-manipulator`)
- `PersonasScreen` (list, create/edit/delete, set active)
- `AccountScreen` (user, tier, sign out, counts; links to subscribe — payments out of scope)
- `TierBadge` / `QuotaBar` (from `tierSnapshot`: `remaining`, `isUnlimited`, `label`)

Web files to port from (read-only reference, same repo):
`src/components/ChatView.tsx` (2731 lines), `ChatMessageSegments.tsx`, `InspectorPanel.tsx`,
`ChatsView.tsx`, `StudioView.tsx`, `CardEditorModal.tsx`, `PersonasView.tsx`,
`DiscoverView.tsx`, `AccountView.tsx`, `IosSegmentedControl.tsx`, `IosConfirmDialog.tsx`,
`AvatarBadge.tsx`, `PersonaPickerPopover.tsx`.

---

## 9. Rules from root `AGENTS.md` that apply to mobile

- **Never work directly on `main`/`master`** — stay on `feat/mobile-app` or a child branch; never
  `git push --force`; never commit secrets or `.env` with tokens.
- **Never stop running services/containers** without explicit user request.
- **Run `npx tsc --noEmit` in `mobile/` after every phase** and fix errors before proceeding; if a
  phase gets too big, commit what works and continue — never leave the tree broken.
- **Don't modify web `src/`** except the CORS middleware (already added at root). Payments
  untouched. All LLM/chat/account calls go through the web `/api/*` routes with an Appwrite JWT.
- **Never put server secrets in the mobile bundle**: only `EXPO_PUBLIC_*` public values
  (`EXPO_PUBLIC_APPWRITE_ENDPOINT`, `EXPO_PUBLIC_APPWRITE_PROJECT_ID`,
  `EXPO_PUBLIC_APPWRITE_DATABASE_ID`, `EXPO_PUBLIC_NORYS_API_BASE`).
- **Use `npx @expo/agent-cli install <pkg>`** for any new dependency (SDK-compatible versions),
  and check `npx @expo/agent-cli status` for Expo Go compatibility before adding native modules.
- Before declaring done: `npx @expo/agent-cli typecheck` and `npx @expo/agent-cli lint` (per
  `mobile/AGENTS.md`), plus `npx tsc --noEmit`.

---

## 10. Getting it on a real device (fastest path — Samsung A27)

The app runs in **Expo Go** on SDK 58 as long as no non-go native module is added (current
dependency set is all Expo Go-compatible: secure-store, network, blur, haptics, clipboard,
linear-gradient, image, image-picker, image-manipulator, fonts, reanimated, gesture-handler).
`expo-image-picker` and `expo-image-manipulator` (round 25) are both in the Expo Go SDK 58 client,
so avatar upload needs no dev build.

```bash
cd /home/hamza/agent-workspaces/wt-roctune-mobile/mobile
cp .env.example .env          # defaults already point at appwrite.iloveteto.com + norys.lol
npm install                   # only if node_modules is missing
npx expo start                # notes: package.json "start" uses --localhost; use "npm run start:lan"
```

- Phone: install **Expo Go** from the Play Store, same Wi-Fi as the machine, scan the QR from the
  terminal (`npx expo start` prints it; `--tunnel` if the network isolates devices).
- Or directly: `npx expo start --android` with the phone connected via USB + Expo Go and adb.
- If using a tunnel: `npx expo start --tunnel` (needs `@expo/ngrok` when prompted).
- The app boots to the login screen: **email sign-in/up** or **Continue as guest**. Google is
  disabled on native (see §3.3).
- For a standalone APK later: `npx eas-cli@latest build -p android --profile preview` requires
  `eas login` + `eas init` (sets `extra.eas.projectId` — not configured yet).
```

## 11. Phases 3–5 shipped and remaining roadmap

### Phase 3 — UI foundation
`src/ui/index.tsx` now contains Screen/SafeArea wrapper, ScreenHeader, Card, Button, Input, ListRow, SegmentedControl, Sheet, gradient Avatar, EmptyState, ErrorNotice, Spinner, and body/prose/mono typography. Tokens and bundled fonts are reused; button interactions use Expo haptics.

### Phase 4 — screens
- Chats list with search, character avatar, long-press rename/delete, and character start route.
- Discover catalog with search and story start/save flow.
- Characters/Studio list with start-chat and delete; editor/generation not yet available.
- Personas create/edit/delete/activate.
- Account tier/quota display, writing-style selection, samplers entry point, and sign-out.
- `/chat/[id]` loads and subscribes to messages, builds prompts through the ported config helper, calls authenticated SSE, applies quota headers, formats roleplay asterisks, and persists user/assistant messages.

### Phase 5 — polish
Expo scheme `norys` and Expo Router provide `norys://chat/:id`; SafeAreaProvider, keyboard avoidance, haptic button selection, loading/empty/error UI, and FlatList are in place. `eas.json` has preview channel/internal APK and production profiles. `app.json` still has an all-zero EAS project placeholder; replace it via EAS project setup before actual OTA/build publication. Prompt parity is automated in `PROMPT_PARITY.md`.

### Phases 6–8 still needed
- **Phase 6 / Inspector + LiveMind:** memory panel and pinned memory CRUD, side-character state, style/author-note controls, and server-gated Inspector UI.
- **Phase 7 / data features:** export, pinned memory workflows, per-chat overrides, offline persistence/queue and robust conflict handling; refine character editor and persona/character generation.
- **Phase 8 / release:** release QA, accessibility/device smoke tests, server-side trusted mobile-shinobi grant (never client-declared), native Google sign-in credentials/Appwrite platform setup, signed APK/EAS credentials, OTA project initialization, and production update validation.

Current verification is static TypeScript. No physical-device build or live Appwrite/SSE end-to-end test was run in this implementation environment.

## 12. Phases 6–8 delivered (2026-12-28)

- Phase 6: chat Inspector sheet with memory list/search/add/delete, summary and author-note editing, LiveMind sync/status, context/token counters, character details, style selection, and per-chat sampler controls. Reuses `src/ui/index.tsx`, `AppContext`, shared prompt builder, and existing schema APIs.
- Phase 7: local TXT/HTML chat export through Expo FileSystem + Sharing; long-press pin/unpin; persisted per-user outgoing queue retries when the app reports connectivity restored; chat overrides are applied when building the request. Queue items are discarded only after they are selected for retry; deleted chats are skipped by normal route resolution and remain queued for user recovery. No exactly-once guarantee exists if the network fails after the server accepts a request but before the client gets the response.
- Phase 8: all mobile `/api/llm/*` wrapper requests send `X-Norys-Client: expo`. Server grants an effective Shinobi snapshot only when `NORYS_MOBILE_TIER_GRANT=1`; this signal is intentionally documented as spoofable (not attestation) and disabled by default. Server still verifies the Appwrite JWT and never trusts a client tier value. Enable only as a launch product decision, then replace with attestation.
- Automated prompt parity: from repo root run `node --experimental-strip-types mobile/scripts/prompt-parity.mjs`; result: `prompt parity ok (4 messages)`.
- Preview APK steps (not run): install EAS CLI with `npx eas-cli@latest`; run `npx eas-cli@latest login`; configure Android package identifier in `mobile/app.json`; run `npx eas-cli@latest init` from `mobile/` to create/link the project and populate `extra.eas.projectId`; review `mobile/eas.json` preview (`distribution: internal`, `buildType: apk`); run `npx eas-cli@latest build -p android --profile preview`; download the signed APK from the EAS build page and install it on a test device. Do not use local `assembleRelease` as a substitute for EAS signing. This environment has no EAS project/credentials, so no build was attempted.
- Google sign-in remains intentionally stubbed. In Appwrite Console: (1) open the Norys project → Auth → Settings → enable Google; (2) create OAuth 2.0 Web client credentials in Google Cloud Console and add the exact redirect/callback URI shown by Appwrite to Authorized redirect URIs; (3) paste the Google client ID/secret into Appwrite's Google provider settings; (4) register Android and iOS native platforms in Appwrite using the final package/bundle IDs; (5) create Android OAuth credentials for the package name and EAS signing-certificate SHA-1, and iOS OAuth credentials for the bundle ID; (6) add required client IDs and redirect scheme to Expo config and implement native callback handling; (7) test sign-in on a signed preview build. Never put the Google client secret in `EXPO_PUBLIC_*`.
- Final verification: `npx expo config --type public --json` resolved Norys/`roctune-mobile`, `norys` scheme, Android package `dev.norys.mobile`, and `expo-sharing` plugin. Marker scan finds no code TODO/FIXME/HACK; the only TODO mention is this historical handoff text, now removed. No physical-device smoke test or live Appwrite streaming test was possible here.


## 12. Phase 9 — chat interactions

- Assistant message horizontal swipes cycle through `swipes[]`; the `activeSwipeIndex` is updated via the existing `updateMessageActiveSwipe` writer and shown as `N / total`.
- Long-press actions offer Regenerate and Continue on the final assistant message. Regenerate appends a capped alternative and makes it active; Continue appends generated text to the active alternative, matching web semantics. Both use authenticated `/api/llm/chat` SSE.
- Long-press Fork on user or assistant messages calls existing `forkChatFromMessage` → `POST /api/chats/fork` with `{ sourceChatId, maxOrderIndex }`, then navigates to the returned chat. The server copies rows through the selected message, including exact `swipesJson` and `activeSwipeIndex` fields.
- Device gesture/stream behavior still needs a real-device smoke test.

## QA pass 2026-12-28

- Android bundle export was verified before this pass (`npx expo export --platform android`, output at `/tmp/norys-export`); it was not rerun.
- Chat message rows and composer are memoized, the message key extractor is stable, and row presentation styles are hoisted to a module `StyleSheet`.
- Connectivity watch exposes teardown for its timer and AppState listener; AppContext pairs teardown with subscriptions. Chat SSE requests receive an AbortSignal and abort on route blur/unmount; stream callbacks and post-stream updates check the mounted/focused guard.
- Chat message and chats-list row render callbacks use `useCallback`; message rows and composer remain memoized.
- Offline retries retain a client message ID and send it in `X-Norys-Client-Message-ID`; queue items are dequeued for sending and re-enqueued with the same ID unless an HTTP response accepts the request. Server-side process-local TTL deduplication now returns an empty accepted SSE for repeats; it prevents a second generation after the first upstream request is accepted, but does not replay a lost answer or dedupe Appwrite message writes. Multi-instance deployments are not covered.
- TypeScript passed before each code commit. Real-device chat streaming, swipe responsiveness, and reconnect behavior remain device-test flags; no device/E2E environment was available.
- **Dedupe landed:** `/api/llm/chat` now recognizes accepted mobile client IDs for a 10-minute process-local TTL and acknowledges a duplicate with an empty `[DONE]` SSE. It is best-effort, not distributed or replayable.

## Prompt parity 2026-12-28

- **Verdict: shared prompt assembly parity is good, but feature parity is not complete.** Web and mobile both build the OpenAI message array client-side with the shared/ported `buildPromptMessages` logic and submit that array to `/api/llm/chat`; the API does not assemble prompts from IDs. The automated fixed-fixture check passes byte-for-byte (`prompt parity ok (4 messages)`).
- The mobile send path includes character card fields (including example dialogues), active persona, writing/style overrides, author's note, memory summary, pinned memories, LiveMind state and active-swipe history. Regenerate/continue build history through the selected message; fork copies the selected history/swipes in Appwrite before opening the new chat. Server tier enforcement remains authoritative for memory/custom-prompt stripping, reply instructions, samplers and context limits.
- Ordinary mobile user sends now supply `X-Norys-Chat-ID` and `X-Norys-Client-Message-ID`, with queued retries preserving the ID. Regenerate/continue calls do not carry these headers and are intentionally outside this user-send dedupe path. The new server TTL map is only in-process, accepts repeats with an empty `[DONE]` SSE, and cannot replay an answer whose stream was lost; it also cannot make the separate Appwrite message append exactly-once. A durable/replayable idempotency record would be needed for that guarantee.
- Web-only inspire directives and some client-side tier gating are not mirrored as mobile features. No prompt-builder divergence was clear enough to warrant a prompt-content fix; the existing fixed-fixture test does not exercise every runtime UI/state combination.

## UI polish pass 2 2026-12-28

- Added designed empty states with iconography and clear next actions for chats, empty discover searches, and Inspector pinned memories; existing character/persona empty states now share the same icon treatment.
- Replaced first-load chat list, discover catalog, and chat-history spinners with restrained skeleton placeholders. Discover's data is local catalog data, so its skeleton only appears while app data initializes.
- Haptics: existing shared Buttons and SegmentedControls already provide selection feedback (send and sheet tabs included); added subtle impact feedback for swipe-alternative changes and destructive delete confirmations. `expo-haptics` was already installed.
- Consolidated the tab-bar surface color as a theme token; export HTML colors now derive from tokens, and Inspector character prose uses the Lora prose style.
- Skipped a broader blanket conversion of every inline font size/color: most are already sourced from semantic token values, and mass editing would add risk without improving the targeted UI. Expo lint reports two pre-existing hook dependency warnings (chat send callback and chats row callback); no errors.
- Verification: `npx tsc --noEmit` passed for each code slice; `npx @expo/agent-cli lint` passed with the two warnings above. No device smoke test was run.

## UI dev round 3 2026-12-28

- Added spring-driven shared sheet presentation/dismissal and refreshed chat streaming feedback, message metadata, and composer press/count details.
- Character rows now open a character-detail sheet with avatar hero, expandable prose, and quick-start action; account includes tier, persona preview, and app version.
- Keyboard handling remains the existing single `KeyboardAvoidingView` (`padding` on iOS only); no extra bottom safe-area padding was added.
- Verification: `npx tsc --noEmit` and `npx expo lint` (zero warnings). No device smoke test was run in this pass.

## UI dev round 4 2026-12-28

- Added stable test IDs and VoiceOver/TalkBack labels to shared buttons, inputs, login actions, character cards and icon-only character actions; shared primary buttons and retry controls retain 44pt minimum targets.
- Added actionable sync-error retry UI, a subtle connectivity banner driven by the existing `expo-network` connectivity watcher, friendly login retry affordance, and a localized failed-stream retry chip wired to regenerate.
- Verification: `npx tsc --noEmit` passed and `npx expo lint` passed with zero warnings before code commits. Device-level offline and streaming failure tests remain outstanding.

## STATUS 2026-12-28 21:52 — development RESUMED: nonstop UI rounds until owner returns

- Owner re-authorized agent-driven work at 21:52: keep running themed UI rounds one after another (verify → report → next round) until the owner messages back. Do NOT leave a dev server running; the owner will device-test themselves.
- **21:57 owner priority: CHAT SECTION PARITY.** The chat experience must match the web `ChatView` as closely as RN allows (layout, bubbles/segments, composer, swipe/regenerate/continue/fork affordances, memory/inspector access, quota UI, error states). Engine order for this track: **codex/luna (openai/gpt-6-luna) first for the long parity passes, then deepseek (evren/deepseek-v4.1-flash) for mechanical leftovers/fixes.** Hours of iteration expected.
- **22:00 owner FINAL task (do LAST, after chat parity): mobile users are stuck on FREE tier — fix the tier experience.** Options (pick with owner later, implement sane default now): enable `NORYS_MOBILE_TIER_GRANT=1` in the web deployment env so signed-in mobile users get the server-side shinobi grant (web env change + redeploy/pm2 reload of norys web, NOT mobile code), and/or show accurate tier/quota in mobile account UI. Never client-declared tier. Keep the spoofable-header caveat documented.
- (Earlier 18:00 pause note superseded; the backlog and maturity assessment below still stand.)
- Branch `feat/mobile-app`, head `d7f15f6`, 44 commits, working tree clean, pushed. `mobile/` `npx tsc --noEmit` = 0, `npx expo lint` = 0 warnings. Root `tests/tiers.test.mjs` 9/9 green.
- A shared Expo dev server was run briefly (pm2 job `norys-expo-dev`, port 19001, LAN `exp://192.168.1.9:19001`) and **deleted** after the session. To run locally yourself: `cd mobile && npm run start:lan` (or `npx expo start --port <free-port> --lan`), scan with Expo Go on the same Wi-Fi. Default port 8081 is occupied on this host by Pterodactyl; 8082/8090 also taken — use 19001+.
- Honest maturity assessment: the app is **feature-complete on paper but UNTESTED on a real device**. Treat every screen as first-run-risky; the `expo/fetch` SSE streaming path, realtime reconnect, and gesture/swipe UX have never executed on hardware. Expect first-device bugs — that is the known state, not a regression.
- Priority backlog for the owner (in order):
  1. Device smoke test on the Samsung A27 via Expo Go: login (email + guest) → chats → send → streaming → swipe/regenerate/continue/fork → Inspector → offline banner.
  2. Fix whatever the smoke test breaks (most likely: SSE parsing under Hermes, FlatList scroll behavior during streaming, keyboard avoidance).
  3. Only after device confidence: EAS project setup + signed preview APK (see §12), Google native OAuth (see §12), attestation-backed mobile tier grant, OTA.
  4. Web-only leftovers (not mobile): `tray-volume-mixer` PR review/merge.
- Every prior section above remains accurate; nothing was reverted. Round-by-round history: rounds 1–4 = bug hunt → polish → a11y/error states, all committed separately with tsc+lint gates.

## Chat parity round 3 — header, Inspector entry, quota meter 2026-12-28

- Chat header now mirrors the web top bar (`src/components/ChatHeader.tsx`): character avatar + name (tap jumps to the Characters tab; there is no character detail route from chat yet), chat title, tier badge, remaining-quota chip (muted/warning/danger at ≤20%/0%), export button, and an Inspector button opening the existing `InspectorSheet` (lock icon when the plan disallows Inspector).
- Context usage is computed in the chat screen with the existing `buildPromptMessages` breakdown (same sources as the composer: tier-capped preset/overrides, memory, live state, pinned memories, author's note) and shown as a compact mono `≈Nk / max` meter (`src/components/ContextTokenMeter.tsx`) under the header and in the Inspector header. Muted normally, warning at the web 90% auto-summary threshold, danger at 95%; reserve is `maxTokens + 256` as in web's usable budget.
- Still open: edit-and-resend flow (no message-edit route/trigger on mobile); header session-switcher popover, inline title rename, delete-chat action and new-chat shortcut from web are not ported; character tap routes to the Characters tab rather than a dedicated detail sheet.
- Luna quota is exhausted, so the parity track continues on deepseek.
- Static verification: `npx tsc --noEmit` and `npx expo lint` pass with zero warnings. No device test run.

## Chat parity audit round 6 2026-12-29

- **A. Stream lifecycle — fixed.** Audited `ChatScreen`: every stream mode (send, regenerate, continue, and edit-and-resend via `saveEdit` → `completeLast`) creates a fresh `AbortController` stored in `streamAbortRef` and is aborted on blur/unmount by the existing `useFocusEffect` cleanup; SSE callbacks and post-stream writes already check `mountedRef` + `signal.aborted`. Two real gaps fixed: `forkFrom` called `setBusy(false)` / `setError` after unmount, and the offline queue retry `.catch` called `setError` without the mount guard. Both now guarded by `mountedRef`. Commit `4daa7a5`.
- **B. ContextTokenMeter cost — no defect found.** `contextBreakdown` is a `useMemo` over `[chat, character, tierSnapshot.limits, activePreset, settings.writingStyle, settings.customSystemPrompt, activePersona, memories, userMessages]`; none of these change on composer keystrokes (`draft` only re-renders the composer subtree). `ContextTokenMeter` itself is a pure render of the numbers and is `React.memo`-independent. No extra memoization or debounce needed.
- **C. Modal stacking — fixed.** Message action flows already use `Alert.alert` whose callbacks open the Edit inline state (no modal) or delete/pin directly, so nothing stacks there. The header title action sheet was the offender: "Delete chat" opened a second `Alert` from inside the first Alert's callback, and "Rename chat" opened `TextPromptModal` (`Modal`) while the Alert was still dismissing — dropped on Android. Both callbacks now run after a 250ms deferral (`afterSheet`) so the sheet has fully closed first. Commit `49bff16`.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit. No device test run (per instructions).

## Chat parity round 7 — typography & grouping 2026-12-29

- **Serif prose in assistant bubbles.** Web keeps UI chrome in Plus Jakarta Sans and renders story prose in Lora. Mobile message rendering now mirrors that split: assistant dialogue text uses `typography.serif` (Lora 400) while user bubbles, speaker names, meta rows, buttons and the composer stay sans. Action/narration segments remain sans italic (as on web) and segment dialogue keeps the 15/22 rhythm. Commit `d6297c3`.
- **Consecutive message grouping.** `MessageRow` receives `isGrouped`, computed in the list renderer as "previous rendered row has the same role". Grouped rows drop the repeated speaker label and the 12pt top margin; the list container no longer applies a uniform `gap`, so the first row of a group carries the spacing instead. Keys remain `message.id`. Commit `14b224b`.
- **Header character detail.** The round-3 character detail sheet moved to `src/components/CharacterDetailSheet.tsx` (shared by Characters tab and chat). Tapping the chat header avatar now opens it for the active character instead of routing to the Characters tab; the quick-start button is omitted because the reader is already chatting with that character. Commit `9ef75de`.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit. No device run (per instructions).

## Chat parity round 8 — route consolidation 2026-12-29

- **Extraction (zero behavior change).** `chat/[id].tsx` no longer defines UI inline. Moved to `src/components/chat/`:
  - `MessageRow.tsx` — the memoized transcript row, including `ChatMessageSegments` usage, swipe `PanResponder`, inline edit form + save/cancel controls, speaker label, meta/token line, swipe counter, and the regenerate/continue streaming state. Owns its 13-entry `StyleSheet`.
  - `ChatComposer.tsx` — persona/preset pickers, draft input, char count, animated send/stop pill. Owns its 7-entry `StyleSheet`.
  - The route file keeps only the state machine and wiring: message/memory subscriptions, context breakdown memo, `completeLast`/`sendMessage`/`saveEdit`/`forkFrom`, action sheets, offline queue retry, export, delete, header/sheets.
- **Dead code & styles.** No unused locals/imports remained in the route after extraction (checked with `tsc --noUnusedLocals` and a usage script). Pruned the duplicated inline `style={{…}}` literals for the streaming, pending, failed-stream and jump-to-latest bubbles into named route `StyleSheet` entries; the row/composer style blocks moved with their components. Empty-chat styles stay in the route.
- **Final `chat/[id].tsx` line count:** 344 (was 362 before extraction; extracted files are `MessageRow.tsx` 57 lines and `ChatComposer.tsx` 39 lines — long single-line JSX, so the route only shrank modestly while its UI markup moved out). Well under the ~600 target.
- **Still worth extracting later:** `MessageRow` is still one dense component (57 long lines) — the inline edit form and streaming placeholder could become `EditMessageBubble` and `StreamingBubble`; the failed-stream retry chip and jump-to-latest pill could join them in a `ChatStatusBubble.tsx`. `messageActions`/`messageActionsAI` remain in the route (they need many screen closures) but are the natural next candidate for a `useMessageActions` hook.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit; `git diff --check` clean. No device run (per instructions).

## Chat parity round 9 — full-build verification 2026-12-29

- **Android bundle builds after the round-8 extraction.** `npx expo export --platform android --output-dir /tmp/norys-export-r9` succeeded: Hermes bytecode `_expo/static/js/android/entry-2fea0a3f57f31ca9fe8dc46ab071de91.hbc` (5.8 MB), export ~14 MB total, wall time 17.7 s. No import/export errors in the extracted `src/components/chat/` files.
- **Mobile static checks.** `npx tsc --noEmit` = 0; `npx expo lint` = 0 (with `.env` loaded for the Expo public variables).
- **Prompt parity.** `node --experimental-strip-types mobile/scripts/prompt-parity.mjs` prints `prompt parity ok (4 messages)`; only the harmless `MODULE_TYPELESS_PACKAGE_JSON` warnings.
- **Web typecheck.** Repo-root `npx tsc --noEmit` = 0, so the branch's middleware/tier server changes typecheck cleanly.
- **Tests.** `node --test tests/` does not resolve on Node 24 (a bare directory argument is loaded as a module, not scanned), so run the file explicitly: `node --test tests/tiers.test.mjs` — 9/9 pass, 0 fail. No stale tier expectations remain.
- No device run (per instructions).

## Chat parity round 11 — API & error-path audit 2026-12-29

- **All `/api/*` calls go through the auth helper.** `fetchWithAppwriteAuth` is the only caller of `apiUrl()` (tier, sync-memory, chats/delete, chats/fork); `/api/llm/chat` uses `fetchWithAppwriteAuthStream`, which is `expo/fetch` + the same JWT/401-retry wrapper. No raw `fetch(apiUrl(...))` remains. Both helpers set `X-Norys-Client: expo` and retry once on 401 with a force-refreshed JWT, so the tier snapshot gets the mobile grant header.
- **Quota/tier errors now refresh the badge.** `/api/llm/chat` returns 429 with `{error, code, retryAfterSec, tierSnapshot}` (daily/fair-use/rate-limit) and 403 for plan gates; the store/chat paths already surfaced `error` text via `ErrorNotice`, but the attached `tierSnapshot` was dropped. Both chat call sites now apply `tierSnapshot` from the error body before throwing, so the header's remaining count updates without waiting for the next poll.
- **Send failures were silent-ish; now retryable.** `completeLast` previously attached retry state only when regenerating an existing message, and a failed `sendMessage` left a generic error with no retry action. Added `failedSend` (prompt history + next order index) so the `ErrorNotice` retry button re-runs generation for the just-sent user message without duplicating the user row, and the error banner shows the server's actual message when present. Offline queue, `ErrorNotice` banner and the failed-stream retry chip were already in place from rounds 8–9.
- **Not changed:** `sync-memory` 403 already carries a friendly plan message; `chats/delete`/`chats/fork` surface `{error}` strings; `refreshTier` intentionally keeps the last snapshot on transient failure. No 5xx-specific copy was added — server error strings are shown as-is by design (NOR-xxx mapping is for auth/data paths).
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit. No device run (per instructions).

## UI parity round 10 — chats tab, discover, auth 2026-12-29

- **Chats tab parity (`98075d5`).** `ChatsScreen` moved to `src/screens/ChatsScreen.tsx` (route is a thin wrapper). Rows mirror the web sidebar/ChatsView anatomy: avatar (falls back to INITIALS badge with `chat.characterName` when the character is missing), title + `formatRelativeTime(updatedAt)` in JetBrains Mono, snippet line, then per-chat rename/delete actions; long-press still opens the shared title action sheet. Added shared `src/lib/time.ts` (port of web `formatRelativeTime`), `src/components/chat/chatActions.ts` (`showChatTitleActions`, `confirmDeleteChat`, `afterSheet`) now reused by `ChatHeader` and `chat/[id].tsx` instead of duplicated Alert code. Added shared `SearchField` to the UI kit (search icon + clear button) and character-filter pills (only rendered when >1 distinct character, like the web sidebar grouping control). Empty state split like web ChatsView: no chats at all vs no search/filter match (with Clear filters). Header reads `Messages (N)` with the web subtitle.
- **Discover parity (`a86ff9d`).** Extracted `src/screens/DiscoverScreen.tsx` porting web `DiscoverView`: header copy, Shuffle button + spotlight (Featured pick, cast line, tagline, Preview/Start chat), search, category pills (active = `#F5F5F7` frost pill with ink text), entry cards as GROUP/SOLO with cast line, 2-line tagline, side/tag chips, footer Add/Added + Start chat. Add saves the card via `saveCharacter({...card,isPublic:false})` and flips to Added; Preview opens the shared `CharacterDetailSheet` and can start the chat. Web-only `publicCharacters`/`onSaveCard` cloning and `edit` modal are skipped: mobile has no public catalog source. Empty search matches web copy.
- **Home: skipped by design.** Web `/` (`src/app/page.tsx` → `AboutExperience`) is a WebGL/GSAP marketing landing (Hero, wave cinema, manifesto, waitlist). There is no mobile home route and no mobile waitlist; not ported.
- **Auth polish (`e23cb72`).** `LoginScreen` now follows web `AuthShell`/`nl-*`: Orbit-Newsreader-equivalent Lora wordmark and headline with `#C8DCFF` italic accent, scene subtitle, sign-up private-preview note, `#FF6961` error line with retry, white 52pt primary pill (ink text) + obsidian secondary button, iOS grouped 52pt email/password rows with inline labels, divider and eye toggle, footer Home/Privacy links (`NORYS_API_BASE`) and terms line. Keyboard avoidance, ready gating and all existing test IDs retained. Web `PrivatePreviewScreen` is web-only (its route gate does not exist on mobile) and is skipped. Added tokens `accentSoft`, `frost`, `alabaster250`, `dangerBright`.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit; all three commits pushed to `feat/mobile-app`. No device run (per instructions).

## UI parity round 12 — account, personas, characters 2026-12-29

- **Account tab (`0557c97`).** `src/screens/AccountScreen.tsx` ports web `AccountView`: centered Apple hero (photo or monogram gradient from the shared avatar palette, display name, guest/email line, provider pill with orange/green dot), Profile group (display name inline edit → `account.updateName` + `refreshUser`, email + verified shield, sign-in method, Account ID with copy via existing `expo-clipboard`), Subscription & usage group (Plan + `until <date>` only for non-free snapshots, Daily messages, Story memory & model, View plans), Workspace & sync group (Chats / Shared characters / User personas counts, default writing style `SegmentedControl` with the CUSTOM plan gate, Live Appwrite Sync), single destructive Sign Out row with web's confirmation copy, and a mono version footer.
  - **Tier values are server-snapshot only.** Every plan label, expiry, remaining/daily limit, memory label and `limits.modelShortLabel` is read from `useApp().tierSnapshot`; the old hard-coded `SHINOBI` badge is gone, no tier constants are derived client-side. On a mobile grant (snapshot already `shinobi`) the screen just renders what the server returned.
  - **View plans** cannot open web's `TierUpgradeModal` (mobile has no public catalog/pricing endpoints); it explains billing is web-managed and opens `${NORYS_API_BASE}/subscribe` via Linking. This is the only drift.
  - Guest→Google linking is intentionally absent: `isGoogleSignInAvailable()` is false on mobile and the shared Appwrite account is linked on web (same message as auth screen).
- **Personas tab (`a0d84e1`).** `src/screens/PersonasScreen.tsx` ports `PersonasView` 1:1 — header with the `{{user}}` subtitle (mono accent renders inside the subtitle string), Create/Edit form card with AI idea row (`/api/llm/generate-persona` via `fetchWithAppwriteAuth`, `Draft with AI`/`Drafting…`) + name (max 80) + description (max 3000) + right-aligned `Save persona`/`Update persona` pill, `Cancel edit`, list rows with name, `active` marker, description (`No description provided` fallback), `Set active`/`Selected` toggle (now also clears the active persona when already active, like web), edit and delete icon buttons, and web's exact delete dialog title/body (`Delete "<name>"?` / "This persona will be permanently removed from your account."). Empty copy matches web (`Default name "User" is used until you create one.`). Auto-activate on first create matches web.
- **Characters tab (`2920c08`).** Moved to `src/screens/CharactersScreen.tsx` and `TabScreens.tsx` deleted. Header is `Characters (N)` with web's subtitle and `New card` action; added the roster `SearchField` (matches name/tagline/scenario/cardType/tags, `No matches` empty card like web); rows now carry avatar, name, tagline→scenario fallback and tag chips, plus start-chat and delete icons; delete confirm uses web's StudioView copy. Empty state mirrors web ("No characters yet" / premise or New card hint). Detail sheet reused unchanged.
  - **Unrecoverable on mobile (web-only):** the Studio master-detail dossier (ls/edit panels, avatar color picker popover, side-character list, quick `Generate & review` strip calling `/api/llm/generate`), the `CardEditorModal` full editor with side characters/public toggle, and `initialSelectedId` deep-link from Account. Mobile only has the compact Create sheet; these are the remaining drift.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit (fixed an `jsx-a11y/alt-text` warning by adding `alt` to the hero photo). No device run. All three commits pushed to `feat/mobile-app`.

## Round 13 — full verification sweep 2026-12-29

- **Android export.** `npx expo export --platform android --output-dir /tmp/norys-export-r13` succeeded in 17.8s; output 14M total (single HBC bundle `entry-*.hbc` 5.9MB + metadata.json).
- **Checks (all 0).** `npx tsc --noEmit` in `mobile/` = 0; `npx expo lint` = 0; `node --experimental-strip-types mobile/scripts/prompt-parity.mjs` → "prompt parity ok (4 messages)"; repo-root `npx tsc --noEmit` (web) = 0.
- **Dangling-ref audit.** No references to deleted `TabScreens`, no `SCREENS` registry entries, and no removed-component imports anywhere under `mobile/src` (grep clean). `src/screens/` holds AccountScreen, CharactersScreen, ChatsScreen, DiscoverScreen, LoginScreen, PersonasScreen.
- **Tab routes.** All five `(tabs)/*.tsx` routes are thin wrappers (3–5 lines) rendering `screens/` components: chats→ChatsScreen, discover→DiscoverScreen, characters→CharactersScreen, personas→PersonasScreen, account→AccountScreen. No fat legacy implementation remains.

## UI parity round 14 — chat feel-good polish 2026-12-29

- **Smart scroll (`61dde8a`).** The list now keeps a ref to the same 140px near-bottom threshold web `ChatView` uses between renders. Auto-follow on content growth and the keyboard-range pinning only run while that ref is true, so streaming never drags a reader who scrolled up; sending a message re-pins first. The floating pill moved into the list wrapper (right/bottom, clear of the composer) and is no longer covered by it; it appears on any user scroll away from bottom and turns accent-tinted with a dot while a reply is pending. `scrollEventThrottle` lowered from 100 to 16 for responsive pill state.
- **Keyboard (no new layout code).** The existing iOS `KeyboardAvoidingView` padding shrinks the list; a `keyboardWillShow`/`keyboardDidShow` listener scrolls to end after the transition only when the reader was pinned, and `keyboardShouldPersistTaps="handled"` plus `keyboardDismissMode="interactive"` stay as before. No extra safe-area padding added.
- **Haptics (`2af57ec`).** `expo-haptics` (already a dependency) now fires: send tap = light impact, first non-empty token of any stream = light impact (one-shot per stream, never per token), long-press action sheet = medium impact, regenerate = selection, destructive confirmations = warning notification (message delete and `confirmDeleteChat`; the Inspector/Characters/Personas medium impacts were left as they were).
- **Composer micro-states (`7439ab3`).** Send is truly disabled (web's `disabled:bg-[#2C2C2E]`) when the draft is empty/whitespace while idle, stop stays danger red, the counter turns accent at 1600 and danger at the 2000 `maxLength` cap, and the multiline input grows to the existing `layout.composeMaxHeight` (140, vs web's 144) then scrolls internally (`textAlignVertical: top`).
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 on the combined tree before the final docs commit. No device run (per instructions); keyboard/pill interplay and haptic intensity still need a hardware smoke test.

## UI parity round 15 — device-safety audit 2026-12-29

- **Fixed — chat top inset (`2500ded`, `9be7bca`).** `chat/[id].tsx` had no top safe-area handling (app is `edgeToEdgeEnabled: true`), so the ChatHeader would sit under the Android status bar / notch. The header wrapper now uses `paddingTop: insets.top + 4`. Tabs/Login were already covered by `Screen`'s `SafeAreaView edges={["top"]}` and Login's `["top","bottom"]`.
- **Fixed — sheet bottom insets.** Shared `Sheet` (Inspector, CharacterDetail) now pads `max(32, insets.bottom + 16)` so content clears the gesture bar.
- **Verified clean — jump pill.** The `↓ Latest` pill is `position: absolute; bottom: 12` inside the list wrapper, which is above the composer row; the composer row itself carries `paddingBottom: insets.bottom`. No overlap with the home indicator.
- **Fixed — Android keyboard mode.** `app.json` now declares `android.softwareKeyboardLayoutMode: "resize"` explicitly (Expo default, but the audit requirement). With resize, `KeyboardAvoidingView behavior` stays `undefined` on Android, so there is no padding+resize double inset; iOS keeps `behavior="padding"` + `keyboardVerticalOffset={8}`.
- **Fixed — touch targets & a11y (`a4a6528`).** Icon-only actions got larger hitSlop (ChatHeader back 10 / export 12 / inspector 12, MessageRow actions 10 and swipe 14, composer send 6, Account name-edit chip buttons 6). Missing `accessibilityRole="button"` added to the MessageRow swipe arrows; composer persona/preset chips and `SegmentedControl` items now have labels, roles and selected/disabled state. Rename/delete/copy/sign-out rows already had labels from rounds 10/12 and were left as-is.
- **Verified clean — existing targets.** Chats row actions (36×40 + hitSlop 6), Personas edit/delete (hitSlop 8), Characters start/delete (34×34 + hitSlop 8), Discover shuffle pill, all shared `Button`s (minHeight 44) and ErrorNotice retry (44×48) already meet 44pt combined.
- **Still needs hardware (cannot verify statically):** keyboard avoidance / composer growth with Samsung A27 (Gboard + predictive bar), haptic strength per event, actual notch/cutout and 3-button-nav vs gesture-bar insets, sheet spring animation under keyboard, status-bar icon contrast on edge-to-edge.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before every commit; four commits pushed to `feat/mobile-app`. No device/emulator run.

## UI parity round 16 — Inspector / LiveMind / export 2026-12-29

Web reference read: `src/components/InspectorPanel.tsx` (2109 lines), `src/components/ChatExportPopover.tsx`, `src/lib/export/chatExport.ts`, and the ChatView call sites. The mobile side panel is the existing bottom `Sheet` (RN equivalent of the web `lg:w-[340px]` aside that itself becomes a sheet under `lg`), kept as-is.

- **Inspector (`afeca24`).** Rebuilt `mobile/src/components/InspectorSheet.tsx` against the web tabs:
  - Tab labels now match web ("Memory / Side chars / Style"); the old "Character" tab body was char-card text and is now the Side-chars prototype shown below.
  - **Context strip** at the top mirrors web: total/limit tok · %, trimmed pill, three-segment system/memory/history bar, health colour (warning at 90%, danger at 95%). The old single `ContextTokenMeter` in the title row was replaced by this strip.
  - **Memory tab**: shared pinned list with `YOU`/`AI` source tag (mono, accent for AI), `N / max` counter from the server tier snapshot, at-limit "limit reached · Shinobi unlocks unlimited" row → plans, add-fact input with round + button, search field, empty text identical to web. Long-term summary section with Summarize action (`/api/llm/summarize`, keeps the last 6 live messages, writes `summaryUpToOrder`), placeholder, maxLength 12000 and the "older messages compacted" hint. Collapsible Author's note with accent dot when filled (web behaviour; previously always shown). Automation section: two real iOS switches — "Auto-sync memory & mind / Updates every 2 turns" and "Auto-summarize at 90%" — wired to `chat/[id].tsx` state (local, matching web's `useState(true)`; not persisted on web either). Save bar only appears when dirty, flashes "Saved" after success (web `isMemoryDirty / savedMemoryFlag`).
  - **Side chars tab**: previously just character card read-only text. Now there is a read-only LiveMind readout (see next section) plus the full character card field set web shows as read-only context: tagline, personality, scenario, backstory, appearance, first message, example dialogue, with a note that edits live in Studio.
  - **Style tab**: Writing style segmented control (Grounded/Cinematic/Custom) with the same tier gate (Custom → View plans on non-Shinobi, plus the "require Shinobi" card), "Apply to this chat only" switch driving `styleOverride` vs global `writingStyle` exactly like web's `handleSelectStyle` / `onUpdateGlobalSettings`, "View system prompt" disclosure showing the real `WRITING_STYLE_PROMPTS`, custom prompt textarea + "Save custom prompt" (Shinobi only), samplers section with Reset, per-chat override switch, the five sliders (temperature/top-p/min-p/repetition penalty/max tokens) disabled until override is on, and the locked card ("Advanced samplers are locked on <tier> · Unlock samplers & <contextLimit> tok") for lower tiers.
  - **Tier gate**: free/expired accounts now get the web locked-inspector view instead of the tabs — daily messages card (remaining / of limit / bar / used / Resets 00:00 UTC from the snapshot), "Inspector locked", "Unlock story memory", the 5-row Upgrade list, View plans → `/subscribe` on web, and the "Free includes 35 short messages/day" footnote. All numbers come from `tierSnapshot` only.
  - **Tier copy**: "Apply to this chat only" now actually persists global style when toggled off (web parity); previously style changes always went to the chat override even when selection should be global.
  - Fixed: summary/sampler saving now uses `SummaryUpToOrder` correctly with `orderIndex` from messages (InspectorMessage now carries optional `orderIndex`; `userMessages` in chat screen passes it).
- **LiveMind (`91d9103`).** Web's LiveMind lives in the Side chars tab of the Inspector panel: `parseLiveMindState` → charKnows ("Only <X> knows"), unknownToChar ("Unknown to <X>"), side characters with role/personality. Mobile now shows the same breakdown as a read-only "LiveMind (n)" card in Memory and as the base of the Side chars tab, with "No extracted LiveMind state yet." empty state and "Extracted on sync; read-only here." note. Editing/adding NPCs (web has add/edit/delete NPC profiles + knows/unknown/pinned per NPC) is **web-only leftover — skipped**; mobile keeps the sync endpoint as the only writer, matching the no-new-editing-rules scope. `chat.liveState` was already written by `sync-memory` and `applyMemorySyncBatch`, so nothing was dead.
- **Export (`438e287`).** New `mobile/src/lib/export/chatExport.ts` mirrors web's builder: `html` (Web Transcript), `md` (Markdown), `txt` (Plain Text) with the same filename rule `safeTitle-Character-YYYY-MM-DD.ext`, same headers/timestamps/escaping and same HTML dark styling. Chat header export action now opens a 3-format sheet labelled like web ("Web Transcript (.html) / Markdown (.md) / Plain Text (.txt)") with a message count in the title, resolves the full history with `fetchMessagesUpToOrder` before building (web's `onResolveAllMessages` equivalent) and writes via `expo-file-system` `File(Paths.cache, filename)` + `expo-sharing` (both already in package.json; no new deps).
  - Web-only leftovers skipped: the export popover's progress counter ("Loading older… N messages"), success check animation/auto-close timers, and the 276px popover layout (RN uses an Alert action sheet, the app's existing pattern); web's mobile breakpoint already renders a bottom sheet, so the shape matches.
- **Not verified on device** (per instructions, no emulator/Expo start): sheet scroll with keyboard, slider drag under the sheet's PanResponder, and HTML export opening in a share target.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit; four commits pushed to `feat/mobile-app`.

## Audit round 17 2026-12-29

- **Fixed — Discover started chats against a non-persisted id.** `AppContext.saveCharacter` returned `void`, so `DiscoverScreen.ensureCard` fell back to the catalog `entry.id` (e.g. `girls-night-sleepover`) while `saveCharacterCard` had generated a different row id; the chat was created with a dangling `characterId` and rendered "This chat is unavailable." `saveCharacter` now returns the persisted id and DiscoverScreen uses it (with a fresh lookup, keeping the web `ensureCardExists` shape).
- **Fixed — Inspector automation switches were dead local state.** `autoMemory`/`autoSummary` in `chat/[id].tsx` were never read. Mirrored web `ChatView`: after each completed reply, auto memory sync runs every 4 turns when enabled, and auto-summarize compacts older history at ≥90% context (same `/api/llm/summarize` + `updateChatMemory({ memorySummary, summaryUpToOrder })` path as the manual button), both gated on tier `allowMemory` and guarded against duplicate runs.
- **Verified clean — hooks/ordering.** All InspectorSheet hooks (`useState/useEffect/useMemo`) sit above the `locked` early return; no conditional hooks. `summarizeOlder` uses `fetchWithAppwriteAuth`, persists `summaryUpToOrder`, and updates local summary state on success; failures surface instead of leaving stale state. Memory/override/sampler writes all go through `updateChatMemory` / `updateChatOverrides` / `updateSamplers` (same writers AppContext uses); save paths are request-then-refresh with Alert on error, no optimistic UI left dangling.
- **Verified clean — new screens.** ChatsScreen/DiscoverScreen/CharactersScreen/AccountScreen use `useMemo`/`useCallback` with complete deps; no direct mutation of AppContext arrays (maps/filters only); ChatsScreen rows keyed by `c.id`, chat list `keyExtractor` = `m.id`; no async loaders in `useEffect` outside the chat screen (which already guards with `mountedRef`).
- **Verified clean — export.** `chatExport.ts` sanitizes filenames (`/ : \\ ? * < > |` + control chars, whitespace→`-`, 72-char cap, fallback name), escapes title/name/timestamp in HTML, no secret fields in any format; `Sharing.isAvailableAsync()` guarded; uses SDK 58 `File(Paths.cache, name)` + `await file.write(content)` (no legacy/new module mix, no permission prompt needed for app cache).
- **Verified clean — app.json / leftovers.** `npx expo config --type public` exits 0 with `android.softwareKeyboardLayoutMode: "resize"`; no TODO/FIXME/console.log introduced since `1f9b9bf`.
- **Deferred.** `AccountScreen.handleSaveName` / `copiedUid` timer lack an unmount guard (minor setState-after-unmount); hardware smoke test of the automation switches + export share sheet still pending.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before the commit; pushed to `feat/mobile-app`.

## Round 18 — perf audit + account guards 2026-12-29

- **Fixed — unmount guards in `AccountScreen`.** Added `mountedRef` (same pattern as `chat/[id].tsx`) so `handleSaveName`'s post-await `setEditingName` / `setActionError` / `setSavingName` are skipped after unmount; `copiedUid`'s 2s timer now lives in a ref, is cleared on unmount, and only fires `setCopiedUid(false)` while mounted.
- **Fixed — token streaming re-rendered every old row.** `renderMessageItem` passed `onSaveEdit={(regenerate) => void saveEditRef.current(item, index, regenerate)}` (a fresh inline arrow per row per render) and passed the live `stream` string to *all* rows, so `React.memo` on `MessageRow` always saw changed props. `onSaveEdit` is now a single `useCallback` that receives the `ChatMessage` and resolves `index` inside `saveEdit`; `streamText` is `""` for rows that are not the stream target; `cancelEdit` is a `useCallback`. Old rows now keep stable props while only the streaming row updates.
- **Fixed — header rebuilt on every token.** `ChatHeader` and `ContextTokenMeter` are now `React.memo`; the six header callbacks are `useCallback`/ref-stable (`handleBack`, `handleShowCharacter`, `handleRenamePress`, `handleDeletePress`, `handleExportPress`, `handleInspectorPress`) instead of inline arrows, so title/character/tier churn no longer rebuilds the header during streaming.
- **Fixed — list churn.** `contentContainerStyle={{ padding: 16 }}` and `onContentSizeChange={() => ...}` were re-created every render; hoisted to `styles.listContent` and `handleListContentSizeChange`. Set `initialNumToRender={20}`, `maxToRenderPerBatch={12}`, `windowSize={9}` (previously defaults: 10 / 10 / 21) for long chats. `keyExtractor` stays `useCallback`; `getItemLayout` intentionally skipped (variable-height bubbles).
- **Documented, not changed (risky).** `MessageRow` still calls `PanResponder.create(...)` on every render of a mounted row, and `ChatMessageSegments` still builds inline style objects per segment. Both are safe semantically but would need a row-level refactor (memoized responder per `item`/`editing`, hoisted segment styles); left as follow-up to avoid behavior changes. `renderMessageItem` still depends on `rows` (for `isGrouped`), so an append re-renders rows once; acceptable since the list itself is short-windowed.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before both commits; pushed to `feat/mobile-app` (`2f71fa6`, `df88aa6`).

## Round 19 — final verification (release candidate) 2026-12-29

- **Expo export (Android).** `npx expo export --platform android --output-dir /tmp/norys-export-r19` exits 0 in 18s: 1 bundle (`_expo/static/js/android/entry-dcafb34c8404c9349508ed9fafd82154.hbc`), 5.7M static JS, 14M total incl. assets, `metadata.json` written.
- **Check verdicts (all green, no fixes needed):**
  - `mobile`: `npx tsc --noEmit` = 0.
  - `mobile`: `npx expo lint` = 0.
  - `mobile`: `npx expo config --type public` exits 0 (Norys / `roctune-mobile`, `norys` scheme, `dev.norys.mobile`).
  - root: `node --experimental-strip-types mobile/scripts/prompt-parity.mjs` → `prompt parity ok (4 messages)` (only the expected MODULE_TYPELESS_PACKAGE_JSON warnings).
  - root: `npx tsc --noEmit` = 0; `node --test tests/tiers.test.mjs` → 9/9 pass, 0 fail.
- **Release candidate status.** Statically the tree is clean and ship-ready on `feat/mobile-app` (head before this docs commit `3890754`): Android export bundles, both TS projects typecheck, lint is 0/0, config resolves, prompt-parity holds against the web prompt sources, and the tier suite is 9/9. Everything accumulated through rounds 13–18 is therefore code-verified or code-reviewed (Inspector/LiveMind/export parity, safe-area and keyboard-layout config, touch-target/a11y pass, unmount guards, streaming memoization and list windowing). What static checks cannot cover is the hardware behaviour noted in rounds 15/17: on the Samsung A27 we still need an Expo Go smoke test of login → chats → send/streaming (Hermes SSE parsing) → swipe/regenerate/continue/fork → Inspector sheet scroll with keyboard and automation switches → export share sheet → offline banner, plus Gboard/predictive-bar keyboard avoidance and composer growth, haptics, real cutout/3-button-nav insets, status-bar contrast on edge-to-edge, and the live Appwrite streaming path — these are the only open items before calling it a real release.

## Round 20 — character editor parity 2026-12-29

Web reference read: `src/components/CardEditorModal.tsx` (839 lines) and the `StudioView.tsx` quick-generate strip, plus `/api/llm/generate/route.ts` for the response shape.

- **`CharacterEditorSheet` (new, `cf5e99f`).** Full create/edit sheet replacing the early `CreateCharacterSheet` (deleted): name* (required, "Name is required"), tagline, tags (comma-separated, 15 cap), personality, appearance, backstory, scenario, first message, example dialogues (mono), system prompt/custom rules; same labels, placeholders and `maxLength` values as web (120/280/6000/3000/8000/6000/8000/8000/6000), avatar colour swatches, avatar image **URL** field + live preview + "Remove image" (no image-picker dep exists; web's file→base64 path is replaced). Inline "Draft fields from a short prompt" → `/api/llm/generate` fills every field like web's AI helper. Save goes through `AppContext.saveCharacter` (uses the returned id, audit-17) and `saveCharacterCard` clamps. KeyboardAvoidingView + ScrollView inside a bottom modal sheet.
- **Edit entry points.** Characters row now has a pencil (`char-edit-<id>`) opening the editor with the card; the shared `CharacterDetailSheet` gained `onEdit` ("Edit character") and the chat screen wires it to its own editor for the active character (detail closes first). Quick strip "Generate & review" (→ `/api/llm/generate`) opens the editor prefilled with the returned draft, matching web Studio.
- **Quick create strip (`4000223`).** Replaced the header-only New card action with web's inline strip: pencil icon, "Describe a character and story premise to draft…", Generate & review button, NOR-302 error notice; empty state copy already matched web.
- **Web-only left behind (documented).** Side-character add/edit/delete rows and per-NPC avatar upload (editor passes the card's existing `sideCharacters`/`sideCharacterAvatars` through untouched and shows a count hint); web's canvas image compression; `cardType` selector (no UI on web either — it is fixed to CHARACTER from Studio).
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before both commits; pushed to `feat/mobile-app`.

## Round 21 — side-character (NPC) parity 2026-12-29

Web references read in full: `src/components/CardEditorModal.tsx` (NPC section + `handleSaveNpc`), `src/components/InspectorPanel.tsx` "characters" tab (`updateSingleNpc`, `handleSaveNpcProfile`, memory/secrets accordion), `src/components/ChatView.tsx` `handleUpdateLiveState`, `src/lib/llm/config.ts` `NpcProfile` / `normalizeNpcProfiles`.

- **`CharacterEditorSheet` (`434b3a5`).** Side-character section now matches web: header "Side characters (n/6)" + subtitle "Optional · auto-loaded into every new chat with distinct voices", empty copy "No side characters yet. Add roommates, rivals, or friends here — or mention them in the AI Draft prompt above.", per-row name + role + personality + "Look: …", Add/Cancel toggle hidden at the 6 cap, Edit / Remove per row, inline form (Name / Role / Personality / Appearance) with web's exact `maxLength` 36/60/140/100, placeholders and "Add character" / "Update" / "Cancel" labels. `handleSaveNpc` mirrors web: trim+slice, reject invalid speaker names with web's error string, match existing by `editingNpcName` (case-insensitive) so edits replace in place, new rows append and `.slice(0, 6)`. Deletes are immediate like web (no confirm dialog exists on web). One deliberate change: the editor now initializes from the card's own `sideCharacters` (web bug fix — previously a non-empty draft array hid the card's NPCs); saving still passes `sideCharacters` + untouched `sideCharacterAvatars` through `AppContext.saveCharacter`.
- **`InspectorSheet` Side chars tab (`cd5450a`).** Web's "characters" tab is the interactive one, so the mobile "Side chars" tab now carries the same controls: LiveMind side-character list with Add (hidden at 6) / Edit / Remove, inline form with web's fields incl. `relationship` (maxLength 120) and labels "New side character" / "Edit <name>" / "Save" / "Update", and the per-NPC "Memory & secrets · n" accordion with Knows privately (`success`), Unknown to <npc> (`warning`), Pinned for <npc> (`accent`) lists — add (160 chars, web placeholder copy) and remove per item. Edits preserve existing `knows`/`unknown`/`pinned` arrays and the `relationship` clamp exactly as web `handleSaveNpcProfile`. Saves go through `updateChatMemory(uid, chatId, { liveState: serializeLiveMindState(next) })` (web `handleUpdateLiveState`), errors surface as `Alert.alert("Could not save", …)`. The Memory tab's LiveMind card stays read-only and now points at the Side chars tab.
- **Still web-only (documented).** Per-NPC avatar upload (`sideCharacterAvatars` is a file→base64 map in web, no image-picker dep in mobile; existing map passes through) and the avatar colour theme per name (`getSpeakerColorTheme`).
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit; pushed to `feat/mobile-app` (`434b3a5`, `cd5450a`).

## Audit round 22 — editor + NPC regression 2026-12-29
- **CharacterEditorSheet round-trip (verified clean):** `CharacterCard` has no category/rating/likes/nsfw/creator/greetings fields in the schema, and `saveCharacterCard` writes a fixed `coreFields` set (partial Appwrite update) without `ownerId` on update, so unknown/legacy columns are never touched. `sideCharacterAvatars`, cardType and isPublic (new-only) pass through; avatar image is kept via `savedImage` (existing BASE64 value survives unless "Remove image"). `key={initialCard?.id ?? "new"}` resets the form per card, so no stale-fields leak between characters; wrapper's early `return null` sits above a child component, so hook order is safe.
- **normalizeNpcProfiles (verified clean):** identical to web — 36/60/140/100 clamps, case-insensitive dedupe, min 2 chars, speaker-name validation, memory fields (knows/unknown/pinned) preserved, 6-cap.
- **Quick-generate strip (verified clean):** draft prefill maps every generated field (name, tagline, personality, appearance, backstory, scenario, firstMessage, exampleDialogues, customRules, tags, sideCharacters); `generating` guard prevents double-submit; NOR-302 shows ErrorNotice; `/api/llm/generate` is auth-only (same as web StudioView), so free mobile users get normal generation or a 502 with a safe toast, never a crash.
- **LiveMind (verified clean):** `updateChatMemory` builds a partial payload (`updatedAt` + only patched keys); `updateLiveState` writes only `liveState` (serializeLiveMindState re-normalizes and drops empty state); `updateSingleNpc` preserves other NPCs and their memories; automation toggles are chat-local state and never touch liveState.
- **Delete flows (parity):** removing an NPC filters only `liveMind.characters`, same as web InspectorPanel; no reference cleanup for knows/unknown/pinned-by-name (they live on the NPC object only).
- **Deferred (low, web-parity kept):** editing a card whose avatarType is `DRAWABLE` saves as `BASE64`; `expandedNpcKey` isn't cleared when an NPC is removed; rapid consecutive NPC memory adds use the render-time `liveMind` (same stale-closure window as web); Inspector bottom `Sheet` has text inputs but no KeyboardAvoidingView; mobile editor has no SCENARIO cardType selector.

## Round 23 — deferred quick-win sweep 2026-12-29
- **Fixed — InspectorSheet keyboard avoidance (`4db695e`).** The unlocked Inspector body (Memory / Side chars / Style tabs, which carry the pinned/knows/unknown adds, NPC forms and sampler fields) is now wrapped in a `KeyboardAvoidingView` (`ios: padding`, same pattern as `CharacterEditorSheet`/`TextPromptModal`); the sheet's `maxHeight: 88%` panel is unchanged. Locked tier view stays as-is (no inputs).
- **Fixed — `expandedNpcKey` on NPC removal (`4db695e`).** Removing the expanded NPC now clears `expandedNpcKey` (and the memory draft reset it already had) so a later NPC with the same key can't inherit an open accordion.
- **Fixed — DRAWABLE avatar preserved (`142cfc6`).** `CharacterEditorSheet` now derives `avatarType` instead of always writing `BASE64`: no image → `INITIALS`, freshly typed URL → `BASE64`, untouched legacy `DRAWABLE` value → kept as `DRAWABLE` (matches web `CardEditorModal`, which saves the initial `avatarType` unless an image is picked).
- **Still deferred (documented, not safe/small):** rapid consecutive NPC memory adds use render-time `liveMind` (stale-closure window identical to web; needs a functional/ref update path and is risky without device testing); `cardType` SCENARIO selector (web has no UI either — fixed to CHARACTER from Studio); `MessageRow` `PanResponder.create` per render and inline `ChatMessageSegments` styles (row-level refactor); web-only `inspire` directives, "recreate at", per-NPC avatar upload and `getSpeakerColorTheme`; hardware smoke test (Samsung A27 keyboard/composer, sheet scroll with keyboard, export share sheet, live Appwrite streaming).
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before each commit; both commits pushed to `feat/mobile-app`.

## Round 24 — cardType selector 2026-12-29
- **Web reference.** `CardType = "CHARACTER" | "SCENARIO"` (`src/lib/appwrite/schema.ts`); web `CardEditorModal` stores it in a read-only `useState` (`initialCard?.cardType ?? initialDraft?.cardType ?? "CHARACTER"`) and has no UI control, so web users cannot pick it either. The only behavioural effect is in `src/lib/llm/config.ts` (`buildSystemPrompt`): SCENARIO titles the card section `### Scenario: <name>` instead of `### Character: <name>`; `/api/llm/generate` passes `cardType` into the idea prompt. Discover/Characters/Studio do not filter or badge by it (Discover only copies it through), and the mobile counterparts do the same (Characters search already matches `cardType` text).
- **Fixed — `CharacterEditorSheet` selector (`666a13a`).** Added `cardType` state (default `initialCard?.cardType ?? initialDraft?.cardType ?? "CHARACTER"`, matching web), a "Card type" `SegmentedControl` with `Character` / `Scenario` pills above the avatar section (iOS-dark, haptics via the shared control), and a one-line hint stating that Scenario cards title the prompt "Scenario" with the same fields. Saving writes the chosen `cardType` (so edits preserve the card's existing type, new cards default to CHARACTER); the AI "Draft with AI" request now sends the selected type instead of the card's type, so scenario drafts use the scenario prompt framing. No Discover/Characters badge added since web has none.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before the commit; pushed to `feat/mobile-app`.

## Round 25 — avatar upload 2026-12-29
- **Web reference.** `CardEditorModal.tsx` `resizeImageToBase64` (canvas, max 256px, JPEG 0.82, `dataUrl.length > 340000` rejected) and `src/lib/chat/npcAvatars.ts` `resizeNpcAvatarToBase64` (max 128px, JPEG 0.80). NPC avatars are only stored via `sideCharacterAvatarsJson` (per-map values must be `data:image/` and `<= 120000` chars in `parseSideCharacterAvatarsJson`). Web's own compression is a single pass — there is no loop; mobile adds a 4-step fallback (0.75× size, −0.1 quality, floor 32px / 0.45) so a pick that lands just over budget still fits instead of failing.
- **New deps (only these two, via `npx expo install`).** `expo-image-picker@~58.0.10`, `expo-image-manipulator@~58.0.16`. The task named `expo-image-utils`, which does not exist on npm (404); `expo-image-manipulator` is SDK 58's bundled image-resize/base64 module (`bundledNativeModules.json` `~58.0.16`), so that was used for the canvas equivalent. `package-lock.json` updated.
- **Config plugin.** `app.json` now lists `["expo-image-picker", { "photosPermission": "Norys uses your photos so you can pick a character or side-character avatar. Photos stay in your card data." }]` (iOS `NSPhotoLibraryUsageDescription`). `npx expo config --type public` exits 0 and shows the plugin. No Android permission config needed (photo picker is permissionless on Android 13+; the plugin handles legacy read). Expo Go vs dev build: **no difference** — both modules ship in the Expo Go client, no prebuild required.
- **`src/lib/avatarImage.ts` (new).** `pickCardAvatar()` / `pickNpcAvatar()` return `{status:"ok",dataUrl} | cancelled | denied | error`. Flow: `requestMediaLibraryPermissionsAsync()` → denied gives the toast-style editor error "Photo access is off. Allow Photos access for Norys in your device settings to pick an avatar." (no settings deep-link, same spirit as web having no permission prompt); `launchImageLibraryAsync({mediaTypes:["images"], allowsMultipleSelection:false, base64:false, quality:1})`; then `ImageManipulator.manipulate(uri).resize({width,height})` on the aspect-correct scaled dims (mirrors web's `scale = min(1, 256/max(w,h))` + `drawImage(w*scale, h*scale)`), `renderAsync()`, `saveAsync({base64:true, compress, format:SaveFormat.JPEG})`, prefixed `data:image/jpeg;base64,`. Budgets are the web constants: card 340000 chars, NPC 120000 chars; over-budget returns web's exact error "Image is too large after compression. Try a smaller image."
- **`CharacterEditorSheet`.** Avatar section keeps the URL `Input` and "Remove image" and adds a "Choose photo" secondary `Button` (`testID character-editor-avatar-pick`) under it; a picked image sets `savedImage` (so the live `<Avatar>` preview updates) and forces `avatarType: "BASE64"` even if the existing card was a legacy `DRAWABLE`. Per-NPC avatars: each side-character row now has a 32px avatar `Pressable` (`character-editor-npc-avatar-<name>`, initials fallback) that picks a 128px JPEG into the local `sideCharacterAvatars` map, which is saved through the existing `sideCharacterAvatars` field of `saveCharacter` — same map/keys web writes (`lowercase(trim(name))`).
- **`InspectorSheet` Side chars tab.** Same per-NPC avatar pressable (`inspector-npc-avatar-<name>`) bound to `chat.sideCharacterAvatars`, persisted with `updateChatMemory(uid, chat.id, { sideCharacterAvatars: {...} })` — the web `InspectorPanel.tsx` upload path (`sideCharacterAvatarsJson`), not the card map. Errors surface as `Alert.alert("Avatar" | "Could not save", …)`.
- **`chat/[id].tsx`.** Message bubbles were reading only `character.sideCharacterAvatars`; they now merge `character.sideCharacterAvatars` + `chat.sideCharacterAvatars` (web `ChatView` `mergedSideAvatars`), so Inspector-uploaded NPC avatars render live in chat.
- **Back-compat.** Cards/chats without base64 keep rendering initials/URL avatars: no schema change, no tier change, no web changes. `Avatar`/`getSideCharacterAvatar` paths untouched; existing `DRAWABLE` values still pass through unless a new photo is picked.
- **Still web-only / unverified.** Camera capture (web has file input only), cropping UI (web has none), image *removal* per NPC (web has none). No device run per instructions: picker permission sheet, Android photo picker and real memory use of huge originals still need a hardware smoke test.
- Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before the commit; `npx expo config --type public` exit 0; pushed to `feat/mobile-app` (`453d6a7`).

## Audit round 26 — turns 23–25 re-check (avatar upload / cardType / NPC bubbles) 2026-12-29
- **Fixed — web-relative avatar paths (`5559b71`).** `avatarImageSource` (`mobile/src/lib/avatar.ts`) treated any value not starting with `data:`/`http`/`file:` as raw base64, so Discover catalog cards (`avatarValue: "/discover/*.jpg"`, `avatarType: "BASE64"`) produced `data:image/jpeg;base64,/discover/...` and rendered a broken image on Discover spotlight/cards, after `saveCharacter`, and in Characters/Chats rows. Web `AvatarBadge.tsx` keeps `"/"`-prefixed paths as URLs. Mobile now resolves leading-`/` values via `apiUrl()` (the web origin hosting `public/discover`); data-URL, remote URL, `file:` and pure-base64 paths are unchanged. No other consumer needed a change (chat NPC bubbles use stored data URLs; `getSideCharacterAvatar` is untouched).
- **Verified clean — picker flow (`CharacterEditorSheet`).** Permission denied/cancel return non-error statuses (cancelled silent, denied/error shown in the editor's error line); `pickingAvatar`/`pickingNpcKey` guards block double-picks; a picked photo clears the typed URL (`setAvatarUrl("")`) and sets `pickedBase64`, so the stale URL is never sent alongside the base64 (web's `avatarValue` state has the same single-slot semantics); `avatarValue = typedUrl || savedImage` means the last action wins, matching web. NPC picks key off `lowercase(trim(name))` like web, and `saveCharacterCard` re-sanitizes the map through `parseSideCharacterAvatarsJson` (drops >120000 chars / non-`data:image/`).
- **Verified clean — cardType prompt parity.** Mobile chats go through the same `buildPromptMessages` in `mobile/src/lib/llm/config.ts` (identical to web `src/lib/llm/config.ts`; `### Scenario:` branch at line 1197 exists) and post `messages` to the shared `/api/llm/chat`; the prompt-parity script's sample is CHARACTER-only, but the SCENARIO branch is byte-identical between the two files. `saveCharacterCard` clamps unknown values to CHARACTER, so a drafting flow cannot persist an invalid type.
- **Verified clean — NPC bubble merge (`chat/[id].tsx`).** `{ ...(character?.sideCharacterAvatars ?? {}), ...(chat?.sideCharacterAvatars ?? {}) }` matches web `ChatView` `mergedSideAvatars` order, so the chat-level Inspector upload wins per key; keys are normalized lowercase-trim in both maps, so no case-collision duplicates. Removing an NPC from the editor does not prune its avatar key (web behaves the same; `parseSideCharacterAvatarsJson` keeps it), and it simply stops being looked up because the speaker is gone; stale chat-level keys for renamed NPCs can still match via web's first-word fallback, same as web.
- **Memory note (not fixed, web-equivalent).** Lists can hold up to ~340k chars per card and ~120k per NPC map; web's context does the same `JSON.parse`/`stringify` of card JSON on load, and RN's Hermes handles these strings without extra copies beyond web's. No change made.
- **Deferred (unchanged):** no camera capture/crop/ NPC-avatar removal (web has neither); no device smoke test of the picker permission sheet and photo picker; `avatarImageSource` absolute-URLs assume the app has network access to the web origin for Discover images (offline Discover spotlight images fail the same way web's `<img>` does when the web origin is unreachable — `Avatar` only falls back to initials when `image` is null, so a failed load leaves the gradient visible).
- Verification: `npx tsc --noEmit` = 0, `npx expo lint` = 0.

## Round 27 — design polish pass (editor / NPC / quick-generate) 2026-12-29

Web-parity was already in place for rounds 20–26; this round is **pure presentation** — no behaviour, schema, limit, network, label or testID changes. Reused existing tokens (`mobile/src/theme/tokens.ts`) + `src/ui` components only; no new deps. Verification: `npx tsc --noEmit` = 0 and `npx expo lint` = 0 before every commit.

- **Editor section grouping (`1254486`).** `CharacterEditorSheet` now groups fields into collapsible sections: **Core** (tagline, tags) → **Roleplay** (personality, appearance, backstory, scenario, first greeting, example dialogues, side characters) → **Advanced** (system prompt / custom card rules). Name, avatar, avatar URL/photo and card type stay always visible on top. Headers follow the Inspector tab styling (11pt uppercase `sansMedium`, `alabaster400` → `accentTint` when open, hairline chevron rotating 180° via `withTiming(motion.timingFast)` + `Easing.out(Easing.quad)`), `accessibilityState={{expanded}}`, and `Haptics.selectionAsync()` on toggle. Sections render **mounted** and hide with `display:"none"`, so input values/focus state are never lost. Save moved out of the scroll body into a sticky bottom bar (`borderTop` hairline, same `obsidian800` as the sheet) with the unchanged title/busy/disabled behaviour of the shared `Button`.
- **Avatar + cardType controls (`099de6c`).** Avatar preview is now a 64pt circle (`Avatar size="xl"`, new `layout.avatarXl` token) inside a 72pt ring; the URL field + `Choose photo` / `Remove` sit in a subtle `obsidian850` bordered group. `Remove` is a secondary pill with a trash icon (label "Remove image" → visible text "Remove"; accessibilityLabel unchanged). `cardType` uses the shared `SegmentedControl`'s new opt-in `accent` prop: the selected pill is filled with `#0A84FF` (white text), selection haptic still comes from the shared control. The `accent` prop is backward compatible — every existing `SegmentedControl` keeps the neutral `obsidian700` pill.
- **NPC rows polish (`53f8473`, `7db6337`).** Editor NPC rows: 40pt avatar, name + role on separate lines, `pencil-outline` / `trash-outline` icon buttons (34pt tap targets, same testIDs/labels). The header `Add` text link became a dashed full-width **“Add character”** row under the list (hidden at the 6 cap and while the form is open; testID `character-editor-npc-add` kept). Inspector LiveMind accordions: the static up/down icon swap was replaced by a shared `AccordionChevron` (rotation animation), the memory section header is an uppercase 11pt label with a tone dot per list, memory items are pills (`obsidian700`, hairline border, wrapping) with an inline X instead of a text "Remove", and the add row's text button became a 36pt round `+` button that turns `accent` when the draft is non-empty. Add/remove handlers, 160-char clamps and all testIDs untouched.
- **Quick-generate strip (`5103182`).** Visual parity with `ChatComposer`: a rounded 24-ish container with the input and a 36pt `arrow-up` send pill; while generating the pill shows an `ActivityIndicator` (no text label change needed since the button is icon-only and keeps `accessibilityLabel="Generate & review"`). Disabled state = `obsidian700` fill. Placeholder, `returnKeyType="send"`, NOR-302 `ErrorNotice` and `generating` guard unchanged.
- **Intentionally left as-is.** Save-bar spinner comes from the existing shared `Button busy`; error notice stays the shared `ErrorNotice` (same as every other screen). Section open/closed state is local to the mounted editor form, so it resets per card like the rest of the draft. The Inspector "Side chars" add/edit form, NPC avatar picks (no removal, web has none), and `cardType` SCENARIO prompt semantics were not touched. No device/emulator run per instructions; layout, chevron timing and chip wrapping still need a hardware smoke test.

## QA smoke checklist (Samsung A27 / Expo Go) — 2026-12-29
Owner runs this on device; each step = expected result. Static gates (tsc/lint/export/parity/tiers) are green up to round 27 (`19eb7d4`).
1. `cd mobile && npm run start:lan` (or `--tunnel`) → Expo Go opens the app, no red screen on boot.
2. Sign in with email → chat list loads; kill the app, reopen → still signed in (SecureStore cookie shim).
3. Google sign-in shows the "use email/guest" note (native OAuth not configured yet) — not an error.
4. Open a chat → send a message → tokens stream; tap Stop mid-stream → partial message persists, no crash.
5. Navigate back mid-stream → app stays responsive; reopen chat → no ghost stream.
6. Long-press a message → Edit / Copy / Pin / Delete / Fork; regenerate + continue render on the assistant row; swipe left/right on a swiped reply changes variant.
7. Keyboard: composer grows multiline, list stays scrollable, send works with keyboard open; no overlap on A27 (no notch, gesture nav).
8. Inspector (shinobi via `NORYS_MOBILE_TIER_GRANT=1` when enabled server-side): pinned add/remove, automation switches persist across reload, Style tab tier-lock for free.
9. Export → html/md/txt → Android share sheet opens, file readable.
10. Airplane mode → offline banner appears; sent message queues; reconnect → banner clears and resend fires.
11. Character editor: create card with gallery photo (permission prompt OK), add NPC (+avatar), save; card shows everywhere; Discover catalog avatars render correctly (regression audit-26).
12. cardType = Scenario card → first generated reply header behaves like web (`### Scenario:`).
13. Deep link `norys://` opens the app (scheme registered in app.json).
Known untested-on-device risks: photo picker memory on huge originals, sheet scroll while keyboard is up, Expo Go vs dev-build differences (none expected: image-picker/sharing/secure-store all Expo Go-compatible).
