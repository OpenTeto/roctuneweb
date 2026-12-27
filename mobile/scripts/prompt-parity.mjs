import assert from "node:assert/strict";
import { buildPromptMessages as webBuild, DEFAULT_SAMPLERS as webSamplers } from "../../src/lib/llm/config.ts";
import { buildPromptMessages as mobileBuild, DEFAULT_SAMPLERS as mobileSamplers } from "../src/lib/llm/config.ts";

const sample = {
  writingStyle: "GROUNDED_MODERN",
  styleOverride: "INHERIT",
  customSystemPrompt: "",
  character: {
    cardType: "CHARACTER",
    name: "Mira",
    tagline: "A guarded archivist",
    personality: "Observant, dry-witted, and slow to trust.",
    backstory: "She keeps records in a coastal town.",
    appearance: "Dark curls and ink-stained fingers.",
    scenario: "A storm has closed the harbor.",
    exampleDialogues: "Mira: \"Try the other door.\"",
    customRules: "",
  },
  persona: { name: "Ari", description: "A patient traveler." },
  memorySummary: "Mira found the brass key in the archive.",
  pinnedMemories: ["The archive floods during spring storms."],
  liveState: "{}",
  authorsNote: "Keep the scene quiet and tense.",
  messages: [
    { role: "USER", content: "I set the key on the desk." },
    { role: "ASSISTANT", content: "Mira watches it without reaching for it." },
  ],
  samplers: webSamplers,
};

const web = webBuild(sample);
const mobile = mobileBuild({ ...sample, samplers: mobileSamplers });
const serialize = (result) => JSON.stringify(result.messages);
assert.equal(serialize(mobile), serialize(web), "mobile prompt messages drifted from web byte-for-byte");
console.log(`prompt parity ok (${web.messages.length} messages)`);
