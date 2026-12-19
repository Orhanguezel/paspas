import { describe, expect, it } from "bun:test";
import { productionMaterial, stockFigures } from "../production-material";
import { yeterlilikQuerySchema } from "../validation";

describe("production recipe quantities", () => {
  it("only requests the expanded view explicitly", () => {
    const input = { urunId: "input", miktar: "720" };
    expect(yeterlilikQuerySchema.parse(input).view).toBeUndefined();
    expect(yeterlilikQuerySchema.parse({...input, view:"production"}).miktar).toBe(720);
    expect(yeterlilikQuerySchema.safeParse({...input, view:"all"}).success).toBe(false);
    expect(productionMaterial(undefined, 0)).toBe(false);
    expect(productionMaterial("production", 0)).toBe(true);
    expect(productionMaterial(undefined, 1)).toBe(true);
  });
  it("never substitutes demand for the stock balance of an untracked material", () => {
    expect(stockFigures(false, 0, 0, 720*2.367)).toMatchObject({
      stokTakipAktif: false, mevcutStok:0, eksikMiktar:0, yeterli:false,
    });
    expect(stockFigures(true, 14, 4, 17)).toMatchObject({
      stokTakipAktif:true, mevcutStok:10, eksikMiktar:7, yeterli:false,
    });
  });
});
