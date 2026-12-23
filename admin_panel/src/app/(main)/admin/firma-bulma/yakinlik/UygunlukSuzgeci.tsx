"use client";

import type {
  MusteriUygunlugu,
  UygunlukFiltresi,
  UygunlukSinifi,
} from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";
import { useYakinlikBankasiQuery } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

import { Select } from "../ui/Controls";
import { FIRSAT_ETIKET, UYGUNLUK_ETIKET } from "./labels";

const SELECT_CLASS = "min-h-10 rounded-sunplex-panel border px-3 text-sm font-bold";

/** Filters the candidate list by product group and customer-fit class. */
export function UygunlukSuzgeci({
  value,
  onChange,
}: {
  value: UygunlukFiltresi;
  onChange: (next: UygunlukFiltresi) => void;
}) {
  const { data } = useYakinlikBankasiQuery();
  return (
    <>
      <Select
        aria-label="Ürün grubu"
        className={SELECT_CLASS}
        value={value.urunGrubu ?? ""}
        onChange={(event) => onChange({ ...value, urunGrubu: event.target.value || undefined })}
      >
        <option value="">Tüm ürün grupları</option>
        {data?.gruplar.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Müşteri uygunluğu"
        className={SELECT_CLASS}
        value={value.uygunluk ?? ""}
        onChange={(event) =>
          onChange({ ...value, uygunluk: (event.target.value || undefined) as UygunlukSinifi | undefined })
        }
      >
        <option value="">Tüm uygunluk sınıfları</option>
        {Object.entries(UYGUNLUK_ETIKET).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </Select>
    </>
  );
}

export function UygunlukHucresi({ value }: { value: MusteriUygunlugu | null }) {
  if (!value) return <span className="text-sunplex-muted-content">—</span>;
  const researched = value.sinif !== "arastirilmali";
  return (
    <div className="max-w-[220px] text-xs" title={`${value.gerekce} ${value.sonrakiAdim}`}>
      <p className="font-bold text-sunplex-content">{UYGUNLUK_ETIKET[value.sinif]}</p>
      <p className="text-sunplex-muted-content">
        {researched
          ? [value.urunGrubu, value.etiket ? FIRSAT_ETIKET[value.etiket] : ""].filter(Boolean).join(" · ")
          : value.gerekce}
      </p>
    </div>
  );
}
