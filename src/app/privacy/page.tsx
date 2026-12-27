import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronRight, Mail } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy | Norys",
  description:
    "How Norys (norys.lol) handles account data, conversations, AI processing, daily limits, and fair-use pacing.",
};

const QUICK_LINKS = [
  { id: "information-collected", label: "Account & data" },
  { id: "ai-processing", label: "AI processing" },
  { id: "plans-and-fair-use", label: "Plans & fair-use" },
  { id: "security", label: "Security" },
  { id: "retention", label: "Retention & deletion" },
] as const;

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-black text-white norys-ios-app selection:bg-white/20 selection:text-white">
      <div className="max-w-[740px] mx-auto px-5 sm:px-8 py-8 sm:py-14 space-y-10">
        {/* Top Navigation */}
        <header className="ios-view-in flex items-center justify-between gap-4">
          <Link
            href="/"
            className="text-[18px] font-bold tracking-[-0.03em] text-white hover:opacity-80 transition-opacity"
          >
            Norys
          </Link>

          <nav aria-label="Privacy navigation" className="flex items-center gap-2">
            <Link
              href="/chat"
              className="ios-press h-9 px-3.5 rounded-[10px] bg-[#1C1C1E] hover:bg-[#2C2C2E] border border-white/[0.08] text-[13px] font-medium text-[#EBEBF5] inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Back to chat</span>
            </Link>
          </nav>
        </header>

        {/* Hero Title */}
        <div
          style={{ animationDelay: "40ms" }}
          className="ios-card-rise space-y-3 border-b border-white/[0.08] pb-8"
        >
          <h1 className="text-[32px] sm:text-[38px] font-bold tracking-[-0.03em] leading-[1.1] text-white">
            Privacy Policy
          </h1>
          <p className="text-[14.5px] sm:text-[15px] text-[#A1A1AA] leading-relaxed max-w-[60ch]">
            A clear overview of what Norys stores, how conversations are processed,
            and how daily limits and fair-use pacing work across plans.
          </p>
          <p className="text-[12.5px] text-[#8E8E93] tabular-nums pt-1">
            norys.lol · Last updated December 25, 2026
          </p>
        </div>

        {/* Quick Jump Sections */}
        <nav
          aria-label="Sections"
          style={{ animationDelay: "80ms" }}
          className="ios-card-rise rounded-[16px] bg-[#1C1C1E] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden"
        >
          {QUICK_LINKS.map((item, idx) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              style={{ animationDelay: `${110 + idx * 30}ms` }}
              className="ios-feature-in ios-row-press px-4 py-3 flex items-center justify-between gap-3 text-[13.5px] text-[#EBEBF5] hover:bg-white/[0.04]"
            >
              <span>{item.label}</span>
              <ChevronRight
                className="w-4 h-4 text-[#636366] shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </a>
          ))}
        </nav>

        {/* Policy Body */}
        <article className="space-y-9 text-[14.5px] leading-[1.7] text-[#D1D1D6]">
          <section
            id="information-collected"
            style={{ animationDelay: "120ms" }}
            className="ios-card-rise scroll-mt-8 space-y-3"
          >
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
              1. Information we collect
            </h2>
            <p>
              When you sign in with Google or email, Norys receives basic account
              details such as your email address, display name, and unique user ID.
              If you choose a guest session, a temporary anonymous identifier is
              created so you can try the app without sharing an email.
            </p>
            <p>
              We do not collect advertising identifiers, sell personal information,
              or share account records with ad networks.
            </p>
          </section>

          <section
            id="content-stored"
            style={{ animationDelay: "150ms" }}
            className="ios-card-rise scroll-mt-8 space-y-3"
          >
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
              2. Content you create and store
            </h2>
            <p>
              Your conversations, message variants, character cards, user personas,
              pinned memories, long-term summaries, author&apos;s notes, and writing
              preferences are stored in our self-hosted Appwrite backend solely to
              power your workspace and sync across sessions.
            </p>
            <div className="rounded-[14px] bg-[#1C1C1E] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden text-[13px]">
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <span className="text-[#EBEBF5]">Chats, messages &amp; memories</span>
                <span className="text-[#8E8E93] text-right">Private to your account</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <span className="text-[#EBEBF5]">Personas &amp; preferences</span>
                <span className="text-[#8E8E93] text-right">Private to your account</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <span className="text-[#EBEBF5]">Plan status &amp; daily counter</span>
                <span className="text-[#8E8E93] text-right">Server-managed (read-only)</span>
              </div>
            </div>
          </section>

          <section
            id="ai-processing"
            style={{ animationDelay: "180ms" }}
            className="ios-card-rise scroll-mt-8 space-y-3"
          >
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
              3. AI processing and third-party providers
            </h2>
            <p>
              To generate replies, character drafts, persona drafts, summaries, and
              memory updates, relevant prompt text and recent messages from your
              active conversation are transmitted over encrypted HTTPS to third-party
              AI inference providers through our server API.
            </p>
            <p>
              Norys does not train its own models on your conversations and never
              attaches your email address or account name to inference requests.
              Third-party providers process prompts under their respective API data
              policies solely to return the requested output.
            </p>
          </section>

          <section
            id="plans-and-fair-use"
            style={{ animationDelay: "210ms" }}
            className="ios-card-rise scroll-mt-8 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
                4. Plans, daily limits &amp; fair-use pacing
              </h2>
              <p className="text-[#A1A1AA] text-[13.5px]">
                All plan limits are verified on our server for every request to keep
                service reliable and responsive for everyone.
              </p>
            </div>

            <div className="rounded-[16px] bg-[#1C1C1E] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden text-[13px]">
              <div className="px-4 py-3.5 grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-4">
                <span className="font-semibold text-white">Free</span>
                <span className="text-[#A1A1AA]">
                  35 messages per UTC day, short replies only, standard story
                  memory, and preset writing styles. Inspector and automated memory
                  tools are locked.
                </span>
              </div>
              <div className="px-4 py-3.5 grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-4">
                <span className="font-semibold text-white">Kohai</span>
                <span className="text-[#A1A1AA]">
                  100 messages per UTC day, longer Medium replies, extended story
                  memory, full Inspector access, long-term summaries, and up to 20
                  pinned facts per chat.
                </span>
              </div>
              <div className="px-4 py-3.5 grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-4">
                <span className="font-semibold text-white">Shinobi</span>
                <span className="text-[#A1A1AA]">
                  Unlimited everyday messaging, full reply length control (Short,
                  Medium, and Full), highest story memory, our best model, unlimited
                  pinned facts, custom system prompts, and full generation controls.
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-[#D1D1D6]">
              <p>
                <strong className="font-semibold text-white">Daily reset:</strong>{" "}
                Daily message counters reset automatically each day at{" "}
                <span className="tabular-nums text-white">00:00 UTC</span>. Unused
                messages do not roll over to the next day.
              </p>
              <p>
                <strong className="font-semibold text-white">
                  Fair-use pacing (Shinobi):
                </strong>{" "}
                To protect system stability and prevent automated scraping, bots, or
                account sharing, Shinobi applies gentle per-minute request pacing
                and a daily fair-use ceiling intended to comfortably cover normal
                personal roleplay. If a limit is temporarily reached, you will see a
                short pause notice until your access resumes automatically or resets
                at <span className="tabular-nums text-white">00:00 UTC</span>.
              </p>
              <p>
                <strong className="font-semibold text-white">Plan expiration:</strong>{" "}
                When a paid plan ends, your account reverts automatically to Free.
                Your existing chats, characters, personas, and saved memories remain
                stored and are never deleted because of a downgrade.
              </p>
            </div>
          </section>

          <section
            id="local-storage"
            style={{ animationDelay: "240ms" }}
            className="ios-card-rise scroll-mt-8 space-y-3"
          >
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
              5. Sessions, local storage &amp; exports
            </h2>
            <p>
              Norys uses authentication tokens and minimal local browser storage
              (for example, remembering your preferred reply length) to keep your
              session active and responsive. We do not use third-party advertising
              cookies.
            </p>
            <p>
              When you export a conversation as HTML, TXT, or Markdown, the file is
              generated directly inside your browser so your transcript is not
              uploaded to an extra export server.
            </p>
          </section>

          <section
            id="security"
            style={{ animationDelay: "270ms" }}
            className="ios-card-rise scroll-mt-8 space-y-3"
          >
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
              6. Security
            </h2>
            <p>
              All traffic between your browser, Norys, and backend services uses
              encrypted HTTPS. Every AI endpoint requires a verified session token,
              and database records enforce per-user access permissions. Plan tiers
              and daily usage records can only be updated by our server.
            </p>
          </section>

          <section
            id="retention"
            style={{ animationDelay: "300ms" }}
            className="ios-card-rise scroll-mt-8 space-y-3"
          >
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
              7. Data retention, deletion &amp; contact
            </h2>
            <p>
              You can delete individual messages, chats, personas, or pinned
              memories inside the app at any time. Deleting a chat also removes its
              associated messages and memories.
            </p>
            <p>
              To request full account deletion or ask a privacy question, contact us
              directly at{" "}
              <a
                href="mailto:hamzamert1137@gmail.com"
                className="text-white underline underline-offset-2 decoration-white/30 hover:decoration-white transition-colors inline-flex items-center gap-1"
              >
                <Mail className="w-3.5 h-3.5 text-[#8E8E93]" strokeWidth={1.75} aria-hidden="true" />
                <span>hamzamert1137@gmail.com</span>
              </a>
              .
            </p>
          </section>

          <section className="ios-card-rise scroll-mt-8 space-y-2">
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-white">
              8. Updates to this policy
            </h2>
            <p>
              We may revise this policy as new features or billing options are
              added. When we make meaningful changes, we will update the date at
              the top of this page.
            </p>
          </section>
        </article>

        {/* Footer */}
        <footer
          style={{ animationDelay: "260ms" }}
          className="ios-footer-settle pt-8 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4"
        >
          <Link
            href="/chat"
            className="ios-press h-10 px-5 rounded-[10px] bg-[#F5F5F7] hover:bg-white text-[#0A0A0A] text-[13.5px] font-semibold inline-flex items-center"
          >
            Open chat
          </Link>
          <Link
            href="/"
            className="ios-press text-[13.5px] font-medium text-[#8E8E93] hover:text-white transition-colors"
          >
            ← Back to Norys
          </Link>
        </footer>
      </div>
    </main>
  );
}
