import { Suspense } from "react";
import ResearchWorkspace from "./research-workspace";
export default function Page() {
  return (
    <Suspense fallback={<p>Firma araştırması yükleniyor…</p>}>
      <ResearchWorkspace />
    </Suspense>
  );
}
