import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { listAutomaticDbBackups, listLegacyDbSnapshots } from "../automatic-backups";

import { tmpFilePath, rmSafe, gunzipIfNeeded } from "../helpers";

describe("tmpFilePath", () => {
  it("returns path in system tmp directory", () => {
    const p = tmpFilePath();
    expect(p.startsWith(tmpdir())).toBe(true);
  });

  it("includes dbdump_ prefix", () => {
    const p = tmpFilePath();
    expect(p).toContain("dbdump_");
  });

  it("appends suffix when provided", () => {
    const p = tmpFilePath(".sql");
    expect(p.endsWith(".sql")).toBe(true);
  });

  it("generates unique paths", () => {
    const a = tmpFilePath();
    const b = tmpFilePath();
    expect(a).not.toBe(b);
  });
});

describe("rmSafe", () => {
  it("removes existing file without throwing", () => {
    const p = join(tmpdir(), `test_rmsafe_${Date.now()}`);
    writeFileSync(p, "test");
    expect(existsSync(p)).toBe(true);
    rmSafe(p);
    expect(existsSync(p)).toBe(false);
  });

  it("does not throw for non-existent path", () => {
    expect(() => rmSafe("/tmp/nonexistent_file_xyz_123")).not.toThrow();
  });

  it("does not throw for undefined/empty", () => {
    expect(() => rmSafe(undefined)).not.toThrow();
    expect(() => rmSafe("")).not.toThrow();
  });
});

describe("gunzipIfNeeded", () => {
  it("returns same path for non-.gz files", async () => {
    const p = "/tmp/test.sql";
    expect(await gunzipIfNeeded(p)).toBe(p);
  });
});


describe("automatic backup inventory", () => {
  it("lists complete daily directories in descending order and verifies the SQL checksum", async () => {
    const root = mkdtempSync(join(tmpdir(), "paspas-backups-test-"));
    const daily = join(root, "daily");
    try {
      for (const id of ["20261122T022406Z", "20261124T022441Z", "20261123T022321Z"]) {
        const dir = join(daily, id);
        mkdirSync(dir, { recursive: true });
        const dump = gzipSync("SELECT 1;\n");
        const checksum = createHash("sha256").update(dump).digest("hex");
        writeFileSync(join(dir, "manifest.json"), JSON.stringify({ created_at: id, host: "test-host", database: "erp" }));
        writeFileSync(join(dir, "SHA256SUMS"), checksum + "  database.sql.gz\n");
        writeFileSync(join(dir, "database.sql.gz"), id === "20261123T022321Z" ? gzipSync("modified") : dump);
      }
      mkdirSync(join(daily, ".partial-20261125T022441Z"));
      mkdirSync(join(daily, "20261131T022441Z"));
      symlinkSync(join(daily, "20261124T022441Z"), join(daily, "20261125T022441Z"));

      const records = await listAutomaticDbBackups(root);
      expect(records.map(({ id, integrity }) => [id, integrity])).toEqual([
        ["20261124T022441Z", "verified"], ["20261123T022321Z", "invalid"], ["20261122T022406Z", "verified"],
      ]);
      expect(records[0]).toMatchObject({ createdAt: "2026-11-24T02:24:41.000Z", host: "test-host", database: "erp" });
      expect(records[0]?.sizeBytes).toBeGreaterThan(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});


describe("legacy backup inventory", () => {
  it("shows existing SQL files and ignores missing files or unsafe names", async () => {
    const directory = mkdtempSync(join(tmpdir(), "paspas-legacy-backups-test-"));
    try {
      const id = "784b7813c1855e9a";
      const filename = `snapshot_20260515_1214_${id}.sql`;
      const created_at = "2026-05-15T12:14:29.698Z";
      writeFileSync(join(directory, filename), "SELECT 1;");
      writeFileSync(join(directory, "index.json"), JSON.stringify([
        { id, filename, created_at, note: "not part of the response" },
        { id: "f598a272f936a521", filename: "snapshot_20260322_1020_f598a272f936a521.sql", created_at },
        { id, filename: "../" + filename, created_at },
      ]));
      expect(await listLegacyDbSnapshots(directory)).toEqual([{ id, createdAt: created_at, sizeBytes: 9 }]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
