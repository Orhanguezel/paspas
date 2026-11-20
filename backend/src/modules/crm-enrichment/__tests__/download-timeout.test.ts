import { describe, expect, it } from "bun:test";
import { EventEmitter } from "node:events";
import { armDownloadTimeout } from "../safe-download";

class SilentRequest extends EventEmitter {
  destroyed = false;
  idle?: () => void;
  destroy() { this.destroyed = true; return this; }
  setTimeout(_ms: number, callback: () => void) { this.idle = callback; return this; }
}

describe("Public download deadlines", () => {
  it("rejects a stalled download even when destroy emits no error or close", async () => {
    const req = new SilentRequest();
    const pending = new Promise((_resolve, reject) => armDownloadTimeout(req as any, reject, 10));
    await expect(pending).rejects.toThrow("Kaynak zaman aşımı.");
    expect(req.destroyed).toBe(true);
  });

  it("also settles on idle timeout when the runtime does not emit error", async () => {
    const req = new SilentRequest();
    const pending = new Promise((_resolve, reject) => armDownloadTimeout(req as any, reject, 100));
    req.idle!();
    await expect(pending).rejects.toThrow("Kaynak zaman aşımı.");
    expect(req.destroyed).toBe(true);
  });

  it("keeps the deadline when a connection closes before its response finishes", async () => {
    const req = new SilentRequest();
    const pending = new Promise((_resolve, reject) => armDownloadTimeout(req as any, reject, 10));
    req.emit("close");
    await expect(pending).rejects.toThrow("Kaynak zaman aşımı.");
  });

  it("clears the deadline after the download promise settles", async () => {
    const req = new SilentRequest();
    let failed = false;
    const cancel = armDownloadTimeout(req as any, () => { failed = true; }, 10);
    cancel();
    req.emit("close");
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(failed).toBe(false);
    expect(req.destroyed).toBe(false);
  });
});
