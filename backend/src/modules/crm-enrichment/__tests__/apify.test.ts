import { describe, expect, it } from "bun:test";
import { ApifyError, apifyFetchPage, verifyApifyToken } from "../apify";

describe("Apify saglayici sozlesmesi", () => {
  it("gecerli token icin users/me yanitini dogrular", async () => {
    const mockFetch = (async () => new Response(JSON.stringify({ data: { id: "user-1" } }), { status: 200 })) as unknown as typeof fetch;
    await expect(verifyApifyToken("apify_api_test_token_123", mockFetch, false)).resolves.toBeUndefined();
  });

  it("401 yanitinda invalid hatasi firlatir", async () => {
    const mockFetch = (async () => new Response("unauthorized", { status: 401 })) as unknown as typeof fetch;
    await expect(verifyApifyToken("apify_api_bad_token_123", mockFetch, false)).rejects.toBeInstanceOf(ApifyError);
  });

  it("apifyFetchPage html icerigini ve final url i dondurur", async () => {
    const mockFetch = (async () => new Response(
      JSON.stringify([{ metadata: { url: "https://example.com/contact" }, html: "<html><body>info@example.com</body></html>" }]),
      { status: 201 },
    )) as unknown as typeof fetch;
    const res = await apifyFetchPage("https://example.com/", "apify_api_test_token_123", 1024 * 1024, mockFetch);
    expect(res.url).toBe("https://example.com/contact");
    expect(res.body.toString("utf8")).toContain("info@example.com");
  });
});
