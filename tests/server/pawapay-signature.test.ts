import {
  createHash,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  verifyPawaPayCallbackSignature,
} from "@/server/payments/pawapay-signature";

const callbackUrl =
  "https://example.com/api/payments/pawapay/webhook";
const rawBody = Buffer.from(
  JSON.stringify({
    checkoutId: "a3000000-0000-4000-8000-000000000001",
    status: "COMPLETED",
  }),
);

function createSignedHeaders(
  publicKey: string,
  privateKey: string,
) {
  const created = Math.floor(Date.now() / 1000);
  const expires = created + 60;
  const contentDigest =
    `sha-512=:${createHash("sha512")
      .update(rawBody)
      .digest("base64")}:`;
  const params =
    '("@method" "@authority" "@path" "signature-date" "content-digest" "content-type")' +
    `;alg="ecdsa-p256-sha256";keyid="TEST_KEY";created=${created};expires=${expires}`;
  const signatureDate = new Date(created * 1000).toISOString();
  const target = new URL(callbackUrl);
  const signatureBase = [
    '"@method": POST',
    `"@authority": ${target.host}`,
    `"@path": ${target.pathname}`,
    `"signature-date": ${signatureDate}`,
    `"content-digest": ${contentDigest}`,
    '"content-type": application/json',
    `"@signature-params": ${params}`,
  ].join("\n");
  const signature = sign(
    "sha256",
    Buffer.from(signatureBase),
    privateKey,
  ).toString("base64");

  return {
    headers: new Headers({
      "content-digest": contentDigest,
      "signature-date": signatureDate,
      "content-type": "application/json",
      "signature-input": `sig-pp=${params}`,
      signature: `sig-pp=:${signature}:`,
    }),
    publicKey,
  };
}

beforeEach(() => {
  process.env.PAWAPAY_API_BASE_URL =
    "https://api.sandbox.pawapay.io";
  process.env.PAWAPAY_API_TOKEN = "test-token";
});

describe("PawaPay callback signature verification", () => {
  it("accepts a valid signed callback", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
      privateKeyEncoding: {
        type: "pkcs8",
        format: "pem",
      },
      publicKeyEncoding: {
        type: "spki",
        format: "pem",
      },
    });
    const signed = createSignedHeaders(
      publicKey,
      privateKey,
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          {
            id: "TEST_KEY",
            key: signed.publicKey,
          },
        ],
      })),
    );

    await expect(
      verifyPawaPayCallbackSignature({
        method: "POST",
        callbackUrl,
        headers: signed.headers,
        rawBody,
      }),
    ).resolves.toBe(true);
  });

  it("rejects a callback with an invalid signature", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
      privateKeyEncoding: {
        type: "pkcs8",
        format: "pem",
      },
      publicKeyEncoding: {
        type: "spki",
        format: "pem",
      },
    });
    const signed = createSignedHeaders(publicKey, privateKey);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          {
            id: "TEST_KEY",
            key: publicKey,
          },
        ],
      })),
    );

    signed.headers.set(
      "signature",
      "sig-pp=:invalid:",
    );

    await expect(
      verifyPawaPayCallbackSignature({
        method: "POST",
        callbackUrl,
        headers: signed.headers,
        rawBody,
      }),
    ).resolves.toBe(false);
  });
});
