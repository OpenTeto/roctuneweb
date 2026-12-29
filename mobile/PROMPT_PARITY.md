# Mobile prompt parity — automated check

The mobile chat screen builds prompt messages with the ported `buildPromptMessages` from `src/lib/llm/config.ts`, the same pure prompt builder used by web. It also uses shared `normalizeRoleplayAsterisks` on streamed and persisted assistant text. Both platforms submit the resulting prompt to the same authenticated `/api/llm/chat` route, where tier policy remains server-enforced.

Run `node --experimental-strip-types mobile/scripts/prompt-parity.mjs` from the repository root. It imports the actual web and mobile prompt builders, passes the same fixed character/persona/memory/history/sampler state, and asserts byte-equal serialized prompt messages. The two config modules are currently byte-identical; keep this check when changing either builder.
