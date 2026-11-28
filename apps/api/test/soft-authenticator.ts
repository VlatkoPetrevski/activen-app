import {
  createHash,
  createSign,
  generateKeyPairSync,
  randomBytes,
  type KeyObject,
} from "node:crypto";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoCBOR } from "@simplewebauthn/server/helpers";

const b64url = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const sha256 = (b: Uint8Array | string) => createHash("sha256").update(b).digest();

/**
 * A software passkey (platform authenticator) for tests: real ES256 keys, real authenticator
 * data and signatures, so the server's WebAuthn verification runs unchanged. Flags: user
 * present + user verified (biometrics or PIN), like a phone or laptop.
 */
export class SoftAuthenticator {
  private readonly credentials = new Map<
    string,
    { key: KeyObject; userHandle: string; counter: number }
  >();

  constructor(
    private readonly origin: string,
    private readonly rpId = new URL(origin).hostname,
  ) {}

  /** The single credential id (tests with one passkey). */
  get credentialId(): string {
    const [id] = this.credentials.keys();
    if (!id) throw new Error("no credential");
    return id;
  }

  create(
    options: PublicKeyCredentialCreationOptionsJSON,
    { counter = 0, flags = 0x45 }: { counter?: number; flags?: number } = {},
  ): RegistrationResponseJSON {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk = publicKey.export({ format: "jwk" });
    const credentialId = randomBytes(32);
    const cose = isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2], // kty: EC2
        [3, -7], // alg: ES256
        [-1, 1], // crv: P-256
        [-2, Buffer.from(jwk.x ?? "", "base64url")],
        [-3, Buffer.from(jwk.y ?? "", "base64url")],
      ]),
    );
    const counterBytes = Buffer.alloc(4);
    counterBytes.writeUInt32BE(counter);
    const idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(credentialId.length);
    const authData = Buffer.concat([
      sha256(this.rpId),
      Buffer.from([flags]), // UP | UV | AT
      counterBytes,
      Buffer.alloc(16), // AAGUID: none
      idLength,
      credentialId,
      Buffer.from(cose),
    ]);
    const attestationObject = isoCBOR.encode(
      new Map<string, unknown>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]) as never,
    );
    const clientDataJSON = Buffer.from(
      JSON.stringify({
        type: "webauthn.create",
        challenge: options.challenge,
        origin: this.origin,
      }),
    );
    const id = b64url(credentialId);
    this.credentials.set(id, { key: privateKey, userHandle: options.user.id, counter });
    return {
      id,
      rawId: id,
      type: "public-key",
      response: {
        clientDataJSON: b64url(clientDataJSON),
        attestationObject: b64url(attestationObject),
        transports: ["internal", "hybrid"],
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    };
  }

  /** Answers a sign-in challenge with the given (or only) credential; the counter goes up. */
  get(
    options: PublicKeyCredentialRequestOptionsJSON,
    {
      credentialId = this.credentialId,
      origin = this.origin,
      flags = 0x05,
      counterDelta = 1,
    }: { credentialId?: string; origin?: string; flags?: number; counterDelta?: number } = {},
  ): AuthenticationResponseJSON {
    const cred = this.credentials.get(credentialId);
    if (!cred) throw new Error("unknown credential");
    cred.counter += counterDelta;
    const counterBytes = Buffer.alloc(4);
    counterBytes.writeUInt32BE(Math.max(0, cred.counter));
    const authData = Buffer.concat([sha256(this.rpId), Buffer.from([flags]), counterBytes]);
    const clientDataJSON = Buffer.from(
      JSON.stringify({ type: "webauthn.get", challenge: options.challenge, origin }),
    );
    const signer = createSign("SHA256");
    signer.update(Buffer.concat([authData, sha256(clientDataJSON)]));
    const signature = signer.sign(cred.key);
    return {
      id: credentialId,
      rawId: credentialId,
      type: "public-key",
      response: {
        clientDataJSON: b64url(clientDataJSON),
        authenticatorData: b64url(authData),
        signature: b64url(signature),
        userHandle: cred.userHandle,
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    };
  }
}
