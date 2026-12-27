# Mobile prompt parity — deferred automated check

The mobile chat screen builds prompt messages with the ported `buildPromptMessages` from `src/lib/llm/config.ts`, the same pure prompt builder used by web. It also uses shared `normalizeRoleplayAsterisks` on streamed and persisted assistant text. Both platforms submit the resulting prompt to the same authenticated `/api/llm/chat` route, where tier policy remains server-enforced.

An executable parity assertion is deferred: the repo has no mobile test runner, and maintaining a second fixture serializer for the web `ChatView`'s large state model would create brittle duplicate prompt logic. Recommended follow-up: export a web-side prompt builder seam and add a shared JSON fixture test (same character/persona/history/samplers; compare message role/content arrays) once phases 6+ extract the web chat logic. This is a documented gap, not a claim of byte-for-byte tested parity.
