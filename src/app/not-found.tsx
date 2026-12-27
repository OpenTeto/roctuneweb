import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-black flex items-center justify-center p-6 text-white">
      <div className="ios-sheet-in w-full max-w-[400px] rounded-[24px] bg-[#1C1C1E] p-7 text-center shadow-2xl">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#2C2C2E] text-[#8E8E93]">
          <Compass className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
        </div>

        <p className="font-mono text-[13px] font-medium tracking-[0.06em] text-[#8E8E93]">
          404
        </p>
        <h1 className="mt-1.5 text-[24px] font-bold tracking-[-0.025em] text-white text-balance">
          Page not found
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-[#8E8E93]">
          The page you are looking for does not exist or may have been moved.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <Link
            href="/chat"
            className="h-11 w-full rounded-full bg-[#0A84FF] hover:bg-[#0077ED] active:scale-[0.98] text-[15px] font-semibold text-white flex items-center justify-center gap-2 transition-[background-color,transform] duration-150"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Back to app</span>
          </Link>
          <Link
            href="/"
            className="h-11 w-full rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] active:scale-[0.98] text-[14px] font-medium text-white flex items-center justify-center transition-[background-color,transform] duration-150"
          >
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
