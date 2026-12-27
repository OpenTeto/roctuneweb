import Link from "next/link";

const ERROR_CODE_REGEX = /\b(NOR-\d{3})\b/g;

export function ErrorNoticeText({ message }: { message: string }) {
  const parts = message.split(ERROR_CODE_REGEX);
  if (parts.length === 1) {
    return <>{message}</>;
  }

  return (
    <>
      {parts.map((part, index) => {
        if (/^NOR-\d{3}$/.test(part)) {
          return (
            <Link
              key={`${part}-${index}`}
              href={`/wiki/errors/nor-codes#${part.toLowerCase()}`}
              className="font-mono font-medium underline underline-offset-2 decoration-current/60 hover:decoration-current transition-opacity hover:opacity-90"
            >
              {part}
            </Link>
          );
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}
