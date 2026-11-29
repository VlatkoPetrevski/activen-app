import { hash, verify } from "@node-rs/argon2";

/** `Algorithm.Argon2id` (a const enum, which this build cannot import). */
const ARGON2ID = 2;

/** Hashes and checks passwords; the stored value is a self-describing PHC string. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  /** The hash was made with weaker parameters than today's: re-hash after a successful check. */
  needsRehash(hash: string): boolean;
}

/**
 * Argon2id with the OWASP Password Storage Cheat Sheet parameters (19 MiB, 2 passes, 1 lane),
 * about 10–20 ms per hash on a server core. The password is NFKC-normalised first so the same
 * letters typed on different keyboards (composed or decomposed) give the same hash.
 */
export class Argon2PasswordHasher implements PasswordHasher {
  constructor(private readonly params = { memoryCost: 19_456, timeCost: 2, parallelism: 1 }) {}

  hash(password: string): Promise<string> {
    return hash(password.normalize("NFKC"), { algorithm: ARGON2ID, ...this.params });
  }

  async verify(stored: string, password: string): Promise<boolean> {
    try {
      return await verify(stored, password.normalize("NFKC"));
    } catch {
      return false; // malformed hash: never a match
    }
  }

  needsRehash(stored: string): boolean {
    const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(stored);
    if (!m) return true;
    const [mem, time, par] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return (
      mem < this.params.memoryCost || time < this.params.timeCost || par !== this.params.parallelism
    );
  }
}
