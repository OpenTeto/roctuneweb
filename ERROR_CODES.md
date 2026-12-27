# Norys Error Codes (Internal Reference)

Internal mapping for user-facing error codes shown in Norys Web App.
End users only see a short friendly message + the `NOR-xxx` code (except for simple self-service input issues like wrong password, invalid email, or rate limits). Raw technical details are logged only to the browser console as `[Norys NOR-xxx]`.

---

## Auth (`NOR-1xx`)

| Code | User Message | Internal Cause | Where to Check |
| --- | --- | --- | --- |
| `NOR-101` | Service is temporarily unavailable. Please try again later. | `NEXT_PUBLIC_APPWRITE_ENDPOINT` or `NEXT_PUBLIC_APPWRITE_PROJECT_ID` is missing at build/runtime. | `.env.local` on build host / server. |
| `NOR-102` | Could not complete Google sign-in. Please try again. | Appwrite OAuth2 callback redirected to `/?auth_error=oauth` (token exchange failure, invalid secret, redirect URI mismatch, or WARP/network timeout to `oauth2.googleapis.com`). | `docker logs appwrite` on `192.168.1.9`, Google Cloud OAuth credentials, `warp-cli tunnel host list`. |
| `NOR-103` | Google sign-in is temporarily unavailable. | Google OAuth2 provider is disabled in Appwrite Console (`user_oauth2_provider_disabled`). | Appwrite Console -> Auth -> Settings -> OAuth2 Providers -> Google. |
| `NOR-104` | Could not verify your session. Please try again. | `account.get()` / session refresh threw an unexpected error (CORS, cookie/proxy issue, or backend outage). | Browser Network tab + `docker logs appwrite` + Cloudflare cache rules. |
| `NOR-105` | Could not start a guest session. Please try again. | `account.createAnonymousSession()` failed (anonymous auth disabled or backend error). | Appwrite Console -> Auth -> Settings -> Anonymous. |
| `NOR-106` | Something went wrong while signing in. Please try again. | Unhandled Appwrite/network error during email sign-in, sign-up, or OAuth launch. | Browser console `[Norys NOR-106]` + `docker logs appwrite`. |
| `NOR-107` | Could not update your account right now. Please try again. | `account.updateName()` or linking Google from Account page failed. | Browser console `[Norys NOR-107]` + `docker logs appwrite`. |

---

## Sync & Data (`NOR-2xx`)

| Code | User Message | Internal Cause | Where to Check |
| --- | --- | --- | --- |
| `NOR-201` | Could not load your account data. Please refresh. | Initial user bootstrap (`createDefaultPreset` / `upsertUserSettings`) failed. | Appwrite TablesDB permissions/indexes for `settings` and `presets`. |
| `NOR-202` | Live sync was interrupted. Please refresh if this continues. | One of the Appwrite table subscriptions (`settings`, `presets`, `characters`, `personas`, `chats`) errored. | Browser console `[Norys NOR-202]` + Appwrite Realtime container (`appwrite-realtime`). |
| `NOR-203` | Could not save this character. Please try again. | `CardEditorModal` `onSave` failed when writing to global `characters` table. | Appwrite `characters` table schema/column sizes & permissions. |
| `NOR-204` | Could not process this image. Try a different file. | Client-side avatar image decode/resize failed (`resizeImageToBase64`). | Unsupported/corrupted image file in browser. |
| `NOR-205` | Could not update this chat. Please try again. | Deleting or updating a chat session failed in `DashboardShell`. | Browser console `[Norys NOR-205]` + Appwrite `chats`/`messages` permissions. |

---

## AI & Generation (`NOR-3xx`)

| Code | User Message | Internal Cause | Where to Check |
| --- | --- | --- | --- |
| `NOR-301` | Could not generate a reply right now. Please try again. | Streaming chat completion (`/api/llm/chat`) failed or returned an error. | PM2 logs (`pm2 logs roctuneweb`) + upstream LLM provider (`rp.raseplus.com` / preset URL). |
| `NOR-302` | Could not generate character details right now. Please try again. | AI character card generator (`/api/llm/generate`) failed. | PM2 logs + Qwen / generator endpoint config. |
| `NOR-303` | Could not generate persona details right now. Please try again. | AI persona generator (`/api/llm/generate-persona`) failed. | PM2 logs + Qwen / generator endpoint config. |
| `NOR-304` | Could not reach the model right now. | Model health check (`/api/llm/models`) failed. | PM2 logs + upstream LLM endpoint status. |
| `NOR-305` | Could not rewrite this message right now. Please try again. | Inspire / guided message rewrite failed in `ChatView`. | PM2 logs + `/api/llm/chat` upstream response. |
