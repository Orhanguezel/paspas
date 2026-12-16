import { redirect } from "next/navigation";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const old = await searchParams;
  const params = new URLSearchParams({ gorunum: "arastirmalar", bilgi: "1" });
  if (typeof old.is === "string") params.set("is", old.is);
  if (typeof old.firma === "string") params.set("tamamla", old.firma);
  redirect("/admin/musteriler?" + params.toString());
}
