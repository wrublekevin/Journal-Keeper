import { describe, expect, it } from "vitest";
import {
  createKeyBundle,
  deriveAuthPassword,
  generateRecoveryKey,
  isPlausibleRecoveryKey,
  normalizeRecoveryKey,
  openText,
  rewrapForPassword,
  rewrapForRecoveryKey,
  sealText,
  toSessionKey,
  unlockWithPassword,
  unlockWithRecoveryKey,
} from "../lib/crypto";

describe("recovery keys", () => {
  it("are six groups of four from the readable alphabet", () => {
    const k = generateRecoveryKey();
    expect(k).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){5}$/);
    expect(isPlausibleRecoveryKey(k)).toBe(true);
  });
  it("tolerate sloppy typing", () => {
    expect(normalizeRecoveryKey("k7qm 2rtd-9wxf h4pl 6bnv c3jz")).toBe("K7QM2RTD9WXFH4P16BNVC3JZ");
    expect(normalizeRecoveryKey("O0")).toBe("00");
  });
});

describe("auth password", () => {
  it("is deterministic, depends on email, and is not the password", async () => {
    const a = await deriveAuthPassword("Me@Example.com ", "correct horse");
    const b = await deriveAuthPassword("me@example.com", "correct horse");
    const c = await deriveAuthPassword("other@example.com", "correct horse");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("key bundle", () => {
  it("unlocks with the password or the recovery key, and nothing else", async () => {
    const rk = generateRecoveryKey();
    const { bundle, key } = await createKeyBundle("correct horse", rk);
    const sealed = await sealText(key, "Dear diary", "entry|u1|2026-11-30");

    const viaPw = await unlockWithPassword(bundle, "correct horse");
    expect(await openText(viaPw, sealed, "entry|u1|2026-11-30")).toBe("Dear diary");

    const viaRk = await unlockWithRecoveryKey(bundle, rk.toLowerCase().replace(/-/g, " "));
    expect(await openText(viaRk, sealed, "entry|u1|2026-11-30")).toBe("Dear diary");

    await expect(unlockWithPassword(bundle, "wrong")).rejects.toThrow();
    await expect(unlockWithRecoveryKey(bundle, generateRecoveryKey())).rejects.toThrow();
  }, 30000);

  it("rejects ciphertext moved to another day", async () => {
    const { key } = await createKeyBundle("pw-123456", generateRecoveryKey());
    const sealed = await sealText(key, "secret", "entry|u1|2026-11-30");
    await expect(openText(key, sealed, "entry|u1|2026-11-29")).rejects.toThrow();
  }, 30000);

  it("survives a password reset via the recovery key", async () => {
    const rk = generateRecoveryKey();
    const { bundle, key } = await createKeyBundle("old password", rk);
    const sealed = await sealText(key, "kept", "ctx");

    const dek = await unlockWithRecoveryKey(bundle, rk, true);
    const updated = { ...bundle, ...(await rewrapForPassword(dek, "new password")) };
    const session = await toSessionKey(dek);
    expect(await openText(session, sealed, "ctx")).toBe("kept");
    expect(await openText(await unlockWithPassword(updated, "new password"), sealed, "ctx")).toBe("kept");
    await expect(unlockWithPassword(updated, "old password")).rejects.toThrow();

    const rk2 = generateRecoveryKey();
    const updated2 = { ...updated, ...(await rewrapForRecoveryKey(dek, rk2)) };
    expect(await openText(await unlockWithRecoveryKey(updated2, rk2), sealed, "ctx")).toBe("kept");
    await expect(unlockWithRecoveryKey(updated2, rk)).rejects.toThrow();
  }, 60000);
});
