import { describe, expect, it } from "vitest";
import { PASSWORD_MAX, passwordProblems } from "../src/password-policy.js";

describe("password policy (NIST 800-63B)", () => {
  it("accepts a long passphrase with no composition rules", () => {
    expect(passwordProblems("korzo na vardar vo maj")).toEqual([]);
    expect(passwordProblems("трчам секое утро")).toEqual([]);
    expect(passwordProblems("tempo-run-at-dawn")).toEqual([]);
  });

  it("counts characters, not bytes (Cyrillic, emoji)", () => {
    expect(passwordProblems("планински трк")).toEqual([]);
    expect(passwordProblems("лозинка123")).toEqual(["common"]);
    expect(passwordProblems("🏃🏃🏃🏃🏃🏃🏃🏃🏃")).toContain("tooShort");
    expect(passwordProblems("ш".repeat(PASSWORD_MAX + 1))).toContain("tooLong");
  });

  it("rejects short ones", () => {
    expect(passwordProblems("kratka1")).toEqual(["tooShort"]);
    expect(passwordProblems("")).toContain("tooShort");
  });

  it("rejects common passwords and their year or symbol variants", () => {
    for (const p of [
      "password123",
      "Password2024!",
      "qwertyuiop",
      "Lozinka123",
      "Skopje2026",
      "1234567890",
      "abcdefghijk",
    ])
      expect(passwordProblems(p), p).toContain("common");
  });

  it("rejects one repeated pattern of few characters", () => {
    expect(passwordProblems("aaaaaaaaaaaa")).toContain("repetitive");
    expect(passwordProblems("abababababab")).toContain("repetitive");
  });

  it("rejects a password built from the email's name", () => {
    expect(passwordProblems("vlatko-is-running", "Vlatko@example.com")).toEqual(["containsEmail"]);
    // Very short names would forbid too much.
    expect(passwordProblems("ana trcha maraton", "ana@example.com")).toEqual([]);
  });
});
