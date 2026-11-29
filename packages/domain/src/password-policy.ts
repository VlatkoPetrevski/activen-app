/**
 * Password rules (NIST SP 800-63B §3.1.1.2): long enough, not a known or easily guessed password,
 * no composition rules ("one capital, one digit") and no expiry. Shared by the API (which
 * enforces) and the web app (which explains while the person types).
 */

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export type PasswordProblem = "tooShort" | "tooLong" | "common" | "containsEmail" | "repetitive";

/**
 * Frequently leaked passwords and their obvious variants, lowercase. A fuller breach check
 * (Have I Been Pwned k-anonymity range API) is a later option; this list stops the top guesses
 * an attacker tries first.
 */
const COMMON = new Set([
  "password",
  "password1",
  "password12",
  "password123",
  "password1234",
  "passw0rd",
  "p@ssw0rd",
  "p@ssword",
  "qwerty",
  "qwertyuiop",
  "qwerty123",
  "qwerty1234",
  "1q2w3e4r",
  "1q2w3e4r5t",
  "1qaz2wsx",
  "1qaz2wsx3edc",
  "zaq12wsx",
  "asdfghjkl",
  "asdfghjkl1",
  "zxcvbnm",
  "zxcvbnm123",
  "iloveyou",
  "iloveyou1",
  "letmein",
  "letmein123",
  "welcome",
  "welcome1",
  "welcome123",
  "admin",
  "admin123",
  "administrator",
  "monkey",
  "dragon",
  "football",
  "baseball",
  "basketball",
  "sunshine",
  "princess",
  "superman",
  "batman",
  "trustno1",
  "starwars",
  "whatever",
  "freedom",
  "shadow",
  "master",
  "michael",
  "jennifer",
  "computer",
  "internet",
  "changeme",
  "secret",
  "secret123",
  "abc123",
  "abcd1234",
  "abcdefgh",
  "abcdefghij",
  "a1b2c3d4e5",
  "test",
  "test1234",
  "testtest",
  "default",
  "login",
  "access",
  "hello123",
  "lozinka",
  "lozinka123",
  "лозинка",
  "лозинка123",
  "makedonija",
  "macedonia",
  "skopje",
  "skopje123",
  "vardar",
  "running",
  "runner",
  "marathon",
  "maraton",
  "garmin",
  "strava",
  "polar",
  "suunto",
  "activen",
  "activen123",
  "training",
  "trening",
  "fitness",
  "cycling",
  "triathlon",
]);

const SEQUENCES = [
  "0123456789012345678901234567890",
  "9876543210987654321098765432109",
  "abcdefghijklmnopqrstuvwxyz",
  "qwertyuiopasdfghjklzxcvbnm",
];

/** Strips a trailing year or digits and symbols: "Password2024!" → "password". */
function core(p: string): string {
  return p.toLowerCase().replace(/[\d\W_]+$/u, "");
}

/** All the problems with a password, empty when it is fine. */
export function passwordProblems(password: string, email?: string | null): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  const chars = [...password.normalize("NFKC")];
  if (chars.length < PASSWORD_MIN) problems.push("tooShort");
  if (chars.length > PASSWORD_MAX) problems.push("tooLong");
  const lower = password.normalize("NFKC").toLowerCase();
  if (COMMON.has(lower) || COMMON.has(core(lower)) || SEQUENCES.some((s) => s.includes(lower)))
    problems.push("common");
  else if (new Set(chars).size <= 3 && chars.length > 0) problems.push("repetitive");
  const local = email?.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && lower.includes(local)) problems.push("containsEmail");
  return problems;
}
