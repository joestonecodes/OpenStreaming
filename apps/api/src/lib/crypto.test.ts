import { describe, expect, it } from "vitest";

import { decrypt, encrypt, sha256 } from "./crypto.js";

describe("crypto helpers", () => {
  it("encrypts and decrypts values", () => {
    const secret = "test-secret";
    const value = "stream-key";
    const encrypted = encrypt(secret, value);

    expect(encrypted).not.toBe(value);
    expect(decrypt(secret, encrypted)).toBe(value);
  });

  it("hashes deterministically", () => {
    expect(sha256("abc")).toBe(sha256("abc"));
  });
});
