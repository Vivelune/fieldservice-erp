import "server-only";

import { createHash, verify } from "node:crypto";

export class PawaPaySignatureError extends Error {
  constructor(message = "Invalid PawaPay callback signature.") {
    super(message);
    this.name = "PawaPaySignatureError";
  }
}

type PublicKeyMap = Map<string, string>;

let publicKeys: PublicKeyMap = new Map();
let publicKeysFetchedAt = 0;
let publicKeysRequest: Promise<void> | null = null;

function getPawaPayPublicKeysUrl(): string {
  const baseUrl = process.env.PAWAPAY_API_BASE_URL;

  if (!baseUrl) {
    throw new PawaPaySignatureError(
      "PawaPay public key configuration is missing.",
    );
  }

  return `${baseUrl.replace(/\/$/, "")}/v2/public-key/http`;
}

async function retrievePawaPayPublicKeys(): Promise<void> {
  const apiToken = process.env.PAWAPAY_API_TOKEN;

  if (!apiToken) {
    throw new PawaPaySignatureError(
      "PawaPay API token is missing.",
    );
  }

  const response = await fetch(getPawaPayPublicKeysUrl(), {
    headers: {
      Authorization: `Bearer ${apiToken}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new PawaPaySignatureError(
      "Unable to retrieve PawaPay public keys.",
    );
  }

  const body: unknown = await response.json();

  if (!Array.isArray(body) || body.length === 0) {
    throw new PawaPaySignatureError(
      "PawaPay public key response is invalid.",
    );
  }

  const keys = new Map<string, string>();

  for (const item of body) {
    if (
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      typeof item.id === "string" &&
      "key" in item &&
      typeof item.key === "string"
    ) {
      keys.set(item.id, item.key);
    }
  }

  if (keys.size === 0) {
    throw new PawaPaySignatureError(
      "PawaPay public key response is empty.",
    );
  }

  publicKeys = keys;
  publicKeysFetchedAt = Date.now();
}

async function publicKeysFor(keyId: string): Promise<PublicKeyMap> {
  const stale =
    Date.now() - publicKeysFetchedAt > 24 * 60 * 60 * 1000;

  if (
    (stale || !publicKeys.has(keyId)) &&
    !publicKeysRequest
  ) {
    publicKeysRequest = retrievePawaPayPublicKeys().finally(() => {
      publicKeysRequest = null;
    });
  }

  if (publicKeysRequest) {
    await publicKeysRequest;
  }

  return publicKeys;
}

function extractSigPp(
  inputHeader: string,
  signatureHeader: string,
): {
  params: string;
  components: string[];
  metadata: string;
  signature: string;
} | null {
  const inputMatch =
    /(?:^|,)\s*sig-pp=(\(([^)]*)\)([^,]*?))(?=\s*(?:,|$))/.exec(
      inputHeader,
    );
  const signatureMatch =
    /(?:^|,)\s*sig-pp=:([^:]+):/.exec(signatureHeader);

  if (!inputMatch || !signatureMatch) {
    return null;
  }

  const params = inputMatch[1];
  const components = inputMatch[2]
    .split(" ")
    .map((component) => component.replaceAll('"', ""));

  return {
    params,
    components,
    metadata: inputMatch[3],
    signature: signatureMatch[1],
  };
}

export async function verifyPawaPayCallbackSignature(input: {
  method: string;
  callbackUrl: string;
  headers: Headers;
  rawBody: Buffer;
  now?: number;
}): Promise<boolean> {
  const contentDigest = input.headers.get("content-digest");
  const signatureInput = input.headers.get("signature-input");
  const signature = input.headers.get("signature");

  if (!contentDigest || !signatureInput || !signature) {
    return false;
  }

  const digestMatch = /sha-512=:([^:]+):/.exec(contentDigest);

  if (!digestMatch) {
    return false;
  }

  const calculatedDigest = createHash("sha512")
    .update(input.rawBody)
    .digest("base64");

  if (digestMatch[1] !== calculatedDigest) {
    return false;
  }

  const sigPp = extractSigPp(signatureInput, signature);

  if (!sigPp) {
    return false;
  }

  const alg = /;alg="([^"]+)"/.exec(sigPp.metadata)?.[1];
  const keyId = /;keyid="([^"]+)"/.exec(sigPp.metadata)?.[1];
  const expires = Number(
    /;expires=(\d+)/.exec(sigPp.metadata)?.[1],
  );
  const now = input.now ?? Date.now();

  if (
    alg !== "ecdsa-p256-sha256" ||
    !keyId ||
    !Number.isFinite(expires) ||
    expires * 1000 <= now
  ) {
    return false;
  }

  let callbackUrl: URL;

  try {
    callbackUrl = new URL(input.callbackUrl);
  } catch {
    return false;
  }

  const authority = callbackUrl.host;
  const path = callbackUrl.pathname || "/";
  const query = callbackUrl.search || undefined;
  const requiredComponents = [
    "@method",
    "@authority",
    "@path",
    "content-digest",
  ];

  if (query !== undefined) {
    requiredComponents.push("@query");
  }

  if (
    requiredComponents.some(
      (component) => !sigPp.components.includes(component),
    )
  ) {
    return false;
  }

  const derived: Record<string, string | undefined> = {
    "@method": input.method,
    "@authority": authority,
    "@path": path,
    "@query": query,
  };
  const lines: string[] = [];

  for (const component of sigPp.components) {
    const value = component.startsWith("@")
      ? derived[component]
      : input.headers.get(component) ?? undefined;

    if (value === undefined) {
      return false;
    }

    lines.push(`"${component}": ${value}`);
  }

  lines.push(`"@signature-params": ${sigPp.params}`);

  let keys: PublicKeyMap;

  try {
    keys = await publicKeysFor(keyId);
  } catch {
    return false;
  }

  const publicKey = keys.get(keyId);

  if (!publicKey) {
    return false;
  }

  try {
    return verify(
      "sha256",
      Buffer.from(lines.join("\n")),
      publicKey,
      Buffer.from(sigPp.signature, "base64"),
    );
  } catch {
    return false;
  }
}
