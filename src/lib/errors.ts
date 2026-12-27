import { AppwriteException } from "appwrite";

export type NorysErrorCode =
  | "NOR-101"
  | "NOR-102"
  | "NOR-103"
  | "NOR-104"
  | "NOR-105"
  | "NOR-106"
  | "NOR-107"
  | "NOR-201"
  | "NOR-202"
  | "NOR-203"
  | "NOR-204"
  | "NOR-205"
  | "NOR-301"
  | "NOR-302"
  | "NOR-303"
  | "NOR-304"
  | "NOR-305";

const PUBLIC_MESSAGES: Record<NorysErrorCode, string> = {
  "NOR-101": "Service is temporarily unavailable. Please try again later.",
  "NOR-102": "Could not complete Google sign-in. Please try again.",
  "NOR-103": "Google sign-in is temporarily unavailable.",
  "NOR-104": "Could not verify your session. Please try again.",
  "NOR-105": "Could not start a guest session. Please try again.",
  "NOR-106": "Something went wrong while signing in. Please try again.",
  "NOR-107": "Could not update your account right now. Please try again.",
  "NOR-201": "Could not load your account data. Please refresh.",
  "NOR-202": "Live sync was interrupted. Please refresh if this continues.",
  "NOR-203": "Could not save this character. Please try again.",
  "NOR-204": "Could not process this image. Try a different file.",
  "NOR-205": "Could not update this chat. Please try again.",
  "NOR-301": "Could not generate a reply right now. Please try again.",
  "NOR-302": "Could not generate character details right now. Please try again.",
  "NOR-303": "Could not generate persona details right now. Please try again.",
  "NOR-304": "Could not reach the model right now.",
  "NOR-305": "Could not rewrite this message right now. Please try again.",
};

/**
 * Logs technical details only to the browser console and returns
 * a safe, user-facing message tagged with an internal error code.
 */
export function reportClientError(code: NorysErrorCode, err?: unknown): string {
  if (err !== undefined) {
    console.error(`[Norys ${code}]`, err);
  }
  return `${PUBLIC_MESSAGES[code]} (${code})`;
}

/**
 * Maps authentication errors to simple, actionable end-user messages.
 * Technical or backend errors are hidden behind a Norys error code.
 */
export function formatAuthError(
  err: unknown,
  fallbackCode: NorysErrorCode = "NOR-106"
): string {
  if (err instanceof AppwriteException) {
    const type = (err.type || "").toLowerCase();
    const msg = (err.message || "").toLowerCase();

    if (type === "user_invalid_credentials") {
      return "Incorrect email or password.";
    }
    if (type === "user_already_exists") {
      return "An account already exists for this email. Switch to Sign in instead.";
    }
    if (type === "user_not_found") {
      return "No account found with that email. Switch to Create account to register.";
    }
    if (type === "general_argument_invalid" && msg.includes("password")) {
      return "Password must be at least 8 characters.";
    }
    if (type === "general_argument_invalid" && msg.includes("email")) {
      return "Please enter a valid email address.";
    }
    if (type === "general_rate_limit_exceeded") {
      return "Too many attempts. Please wait a moment and try again.";
    }
    if (type === "user_oauth2_provider_disabled") {
      return reportClientError("NOR-103", err);
    }

    return reportClientError(fallbackCode, err);
  }

  return reportClientError(fallbackCode, err);
}
