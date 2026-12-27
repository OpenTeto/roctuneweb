# Roctune Web - Agent Guide

This is a dual-platform AI roleplay application with a Next.js web studio and Expo mobile app. Both share Firestore for data sync and use an OpenAI-compatible LLM API for chat generation.

---

## Platform Overview

### Web (Next.js 15)
- **Primary use**: Desktop-focused AI roleplay studio with live Firestore sync and 32K context
- **Tech stack**: Next.js 15.2.0, React 19, TypeScript, Tailwind CSS
- **Build commands**:
  ```bash
  npm run dev        # Start dev server (port 3000)
  npm run build      # Production build (.next/)
  npm start          # Production server
  npm run lint       # ESLint with Next.js config
  npm run typecheck  # TypeScript check (noEmit)
  ```

### Mobile (Expo/React Native)
- **Primary use**: iOS/Android app for character creation and chat on the go
- **Tech stack**: Expo SDK 58, React Native 0.88, React 19, TypeScript
- **Build commands**:
  ```bash
  npx expo start          # Start dev server (Expo Go compatible)
  npx expo run:android    # Android build/run
  npx expo run:ios        # iOS build/run (requires Xcode or EAS)
  npx tsc --noEmit        # Typecheck
  npx expo-doctor         # Dependency diagnosis
  ```

For local Windows APK builds, follow `mobile/ANDROID_BUILD_WINDOWS.md`. It documents the short-path workaround and requires cleaning the SDK and build caches after producing the APK.

---

## Data Architecture

### Firestore Schema

All collections live under `/users/{userId}` and are accessible only by the authenticated owner.

**Collections:**
- `settings` - User preferences (active preset, writing style, active persona)
- `presets` - OpenAI-compatible LLM API configurations (name, baseUrl, apiKey, modelId, samplers)
- `characters` - Roleplay character cards (cardType, personality, backstory, appearance, scenario, avatar)
- `personas` - User personas (user identity for placeholder substitution)
- `chats` - Chat sessions with per-chat configuration overrides
- `chats/{chatId}/messages` - Message history with swipes support
- `chats/{chatId}/memories` - Permanent pinned memories (append-only)

**Shared database ID**: `ai-studio-android-nocturne-7880c09c-1721-4752-8148-072bdc02da87`

### LLM API

**Provider**: Rase+ (https://rp.raseplus.com/v1)

**Model**: `cydonia-24b-uncensored`

**Writing Styles:**
- `GROUNDED_MODERN` - Casual modern dialogue, concise paragraphs
- `CINEMATIC` - Sensory-rich with atmospheric scene-setting
- `CUSTOM` - User-provided system prompt

**Key conventions:**
- Actions/narration wrapped in `*asterisks*`
- Dialogue wrapped in `"double quotes"`
- Placeholders: `{{char}}`, `{{user}}`

---

## Project Structure

```
roctuneweb/
├── src/                     # Web app source
│   ├── components/          # Shared React components
│   │   ├── AuthGate.tsx     # Auth wrapper with loading/error states
│   │   ├── DashboardShell   # Main layout shell
│   │   ├── StudioView       # Character management view
│   │   ├── PersonasView     # Persona management
│   │   ├── ChatsView        # Chat history list
│   │   ├── ChatView         # Active chat interface
│   │   ├── CardEditorModal  # Character card editor modal
│   │   └── ...
│   ├── app/                 # Next.js app router
│   │   ├── layout.tsx       # Root layout with fonts (Plus Jakarta, Lora, JetBrains Mono)
│   │   ├── page.tsx         # Entry point with AuthGate wrapper
│   │   ├── globals.css      # Tailwind imports + custom CSS vars
│   │   └── api/llm/         # API routes for LLM operations
│   │       ├── chat/route.ts        # Generate completions
│   │       ├── generate/route.ts    # Alias for chat
│   │       ├── models/route.ts      # Available models list
│   │       ├── summarize/route.ts   # Summarize chat history
│   │       ├── extract-memory/route.ts  # Extract memories from messages
│   │       └── benchmark/route.ts   # LLM endpoint health check
│   └── lib/
│       ├── firebase/        # Firebase SDK setup and schema helpers
│       │   ├── client.ts    # Auth/db initialization
│       │   └── schema.ts    # SCHEMA_CONFIG, types, CRUD helpers
│       └── llm/             # LLM utilities
│           ├── config.ts    # LLM_CONFIG, DEFAULT_SAMPLERS, prompt builders
│           ├── sse.ts       # Server-Sent Events client
│           └── server-sse.ts# SSE wrapper for API routes
├── mobile/                  # Expo mobile app
│   ├── src/
│   │   ├── components/      # Shared native components (AvatarBadge, FormattedText, etc.)
│   │   ├── context/         # React contexts (AppContext is primary)
│   │   ├── theme/           # Design tokens (colors, spacing, typography)
│   │   └── lib/             # Firebase and LLM clients (mirrors web/lib/)
│   ├── app/                 # Expo Router screens
│   │   ├── _layout.tsx      # Root navigator with auth guards
│   │   ├── (tabs)/          # Tab bar (index, characters, settings)
│   │   ├── auth.tsx         # Authentication screen
│   │   ├── chat/[id].tsx    # Chat detail screen
│   │   ├── character-editor.tsx
│   │   └── chat-memory.tsx
│   ├── App.tsx              # Fallback entry (unused when using expo-router)
│   ├── app.json             # Expo config with plugins and updates
│   └── assets/              # Icons and splash images
```

---

## Key Patterns

### 1. Auth Flow

- **Anonymous** and **email/password** sign-in supported
- **Google Sign-In** via Firebase Auth (web client ID configured)
- Auth guard redirects unauthenticated users to `/auth`
- Data sync only starts after auth is ready

### 2. Data Sync Pattern

`AppContext` in mobile (similar structure in web) uses parallel subscriptions:

```typescript
// For each collection:
subscribeCharacters(uid, onSnapshot, onError);
subscribePresets(uid, onSnapshot, onError);
// ... etc
```

- `dataReady` flag tracks when all collections have synced
- Errors shown globally via `syncError` state

### 3. Character Card Structure

All text fields support `{{char}}` and `{{user}}` substitution:

```typescript
{
  cardType: "CHARACTER" | "SCENARIO",
  name, tagline, personality, backstory,
  appearance, scenario, firstMessage,
  exampleDialogues, tags, customRules,
  avatarType: "DRAWABLE" | "BASE64" | "INITIALS",
  avatarValue, avatarColorHex
}
```

### 4. Chat Session Overrides

Chats support per-session sampler overrides in addition to inherited preset settings:

- `styleOverride`: `INHERIT` | `GROUNDED_MODERN` | `CINEMATIC` | `CUSTOM`
- `temperatureOverride`, `topPOverride`, `minPOverride`, `repetitionPenaltyOverride`
- `maxTokensOverride`
- `authorsNote`, `memorySummary` for context

### 5. Message Formatting

**Streaming responses** are auto-formatted by `normalizeRoleplayAsterisks()`:

```typescript
// Input: "She smiles."Are you okay?"
// Output: "*She smiles.* \"Are you okay?\""
```

---

## Environment Variables

### Web (`.env.local.example`)
```bash
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_DATABASE_ID=ai-studio-android-nocturne-7880c09c-1721-4752-8148-072bdc02da87
```

### Mobile (`.env.example`)
```bash
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=
EXPO_PUBLIC_FIREBASE_DATABASE_ID=ai-studio-android-nocturne-7880c09c-1721-4752-8148-072bdc02da87
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=
```

---

## Gotchas

### 1. Expo SDK Changes
Expo ships breaking changes every SDK release. Before adding/modifying Expo APIs:
1. Check `expo` version in `mobile/package.json`
2. Fetch docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. Read `https://docs.expo.dev/llms.txt` for LLM corrections

### 2. Native Directories
- `ios/` and `android/` are **generated** (Continuous Native Generation)
- Never edit them directly—configure via `app.json` and config plugins
- After adding native modules, run `npx expo run:ios|android` or EAS build

### 3. Firebase Database ID
Both web and mobile use the **same Firestore database ID** for cross-platform sync.

### 4. Package Manager
Use `npx expo install <package>` instead of npm/yarn/pnpm add to resolve SDK-compatible versions.

### 5. TypeScript Strict Mode
Both projects use `strict: true`. Pay attention to:
- Explicit `undefined` handling
- Non-nullable types by default
- Module resolution via `bundler` (Next) and Expo's base config

---

## Testing

Run lint and typecheck before declaring tasks done:

```bash
# Web
npm run lint
npm run typecheck

# Mobile
npx expo lint      # if configured
npx tsc --noEmit
```

---

## Deployment

### Web (Firebase Hosting)
- `firebase deploy` from project root
- Next.js output goes to `.next/`
- Environment variables injected at build time

### Mobile (EAS)
```bash
# Build and submit to stores
eas build --profile production
eas submit

# Over-the-air updates
eas update --branch production
```

Use `bunx eas-cli <command>` in Bun projects.

---

## Common Tasks

### Add a new LLM API endpoint
1. Update `mobile/src/lib/llm/config.ts` and `src/lib/llm/config.ts`
2. Add preset to Firestore for user customization
3. Update `WRITING_STYLE_PROMPTS` if adding new style templates

### Add a new Firebase collection
1. Define schema in `SCHEMA_CONFIG` (field lists, paths)
2. Add validator function in `firestore.rules`
3. Create CRUD helpers in `lib/firebase/schema.ts`

### Add a new UI component
- Web components live in `src/components/`
- Mobile shared components in `mobile/src/components/`
- Keep prop types consistent across platforms

---

## Useful Resources

- Next.js: https://nextjs.org/docs
- Expo SDK 58: https://docs.expo.dev/versions/v58.0.0/
- Firestore Security Rules: https://firebase.google.com/docs/firestore/security/get-started
- Rase+ API: https://rp.raseplus.com/docs
