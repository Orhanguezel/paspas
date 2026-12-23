"use client";

import { Fragment, useState } from "react";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { UygunlukSinifi } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";
import { useFirmaUygunluklariQuery } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

import { countryDisplay } from "../countries";
import { KanitListesi } from "./KanitListesi";
import { LabelSelect } from "./LabelSelect";
import { errorMessage, FIRSAT_ETIKET, HEDEF_ETIKET, ROL_ETIKET, UYGUNLUK_ETIKET, UYGUNLUK_RENK } from "./labels";

const CLASS_OPTIONS: Array<[UygunlukSinifi | "all", string]> = [
  ["all", "Tüm sınıflar"],
  ...(Object.entries(UYGUNLUK_ETIKET) as Array<[UygunlukSinifi, string]>),
];
const COLUMNS = ["Firma", "Ürün grubu", "Müşteri uygunluğu", "Hedef ürün", "Rol", "CRM", "Sonraki adım", "Kanıt"];

export function FirmaUygunlukListesi({ urunGrubu }: { urunGrubu?: string }) {
  const [sinif, setSinif] = useState<UygunlukSinifi | "all">("all");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const { data, error, isFetching } = useFirmaUygunluklariQuery({
    urunGrubu,
    uygunluk: sinif === "all" ? undefined : sinif,
  });
  const items = data?.items ?? [];

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Firma uygunluğu</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Kanıtı girilen firmalar. Güçlü komşu portföy, firmanın hedef ürünü sattığını göstermez.
          </p>
        </div>
        <div className="w-60">
          <LabelSelect label="Uygunluk sınıfı" value={sinif} options={CLASS_OPTIONS} onChange={setSinif} />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(error)}
        </p>
      ) : null}
      {!error && !items.length ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          {isFetching ? "Yükleniyor…" : "Bu seçimde kanıtı olan firma yok."}
        </p>
      ) : null}
      {items.length ? (
        <Table className="text-xs">
          <TableHeader>
            <TableRow>
              {COLUMNS.map((name) => (
                <TableHead key={name}>{name}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const key = `${item.firmaAnahtari}|${item.urunGrubu}`;
              const roles = [
                ...new Set(
                  item.kanitlar.filter((kanit) => kanit.durum === "onayli").map((kanit) => ROL_ETIKET[kanit.rol]),
                ),
              ];
              return (
                <Fragment key={key}>
                  <TableRow className="align-top">
                    <TableCell className="whitespace-normal">
                      <strong>{item.firmaAdi}</strong>
                      <br />
                      <span className="text-muted-foreground">{countryDisplay(item.ulke)}</span>
                    </TableCell>
                    <TableCell>{item.urunGrubu}</TableCell>
                    <TableCell className="min-w-56 whitespace-normal">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={UYGUNLUK_RENK[item.sinif]}>{UYGUNLUK_ETIKET[item.sinif]}</Badge>
                        {item.etiket ? <Badge variant="outline">{FIRSAT_ETIKET[item.etiket]}</Badge> : null}
                      </div>
                      <p className="mt-1">{item.gerekce}</p>
                    </TableCell>
                    <TableCell>{HEDEF_ETIKET[item.hedefUrun]}</TableCell>
                    <TableCell className="whitespace-normal">{roles.join(", ") || "—"}</TableCell>
                    <TableCell>
                      {item.crmMusteriId ? (
                        <Link className="underline" href={`/admin/musteriler/${item.crmMusteriId}`}>
                          Kayıtlı
                        </Link>
                      ) : (
                        "Kayıt yok"
                      )}
                    </TableCell>
                    <TableCell className="min-w-48 whitespace-normal">{item.sonrakiAdim}</TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-expanded={openKey === key}
                        aria-label={`${item.firmaAdi} kanıtlarını göster`}
                        onClick={() => setOpenKey(openKey === key ? null : key)}
                      >
                        {item.kanitlar.length}
                      </Button>
                    </TableCell>
                  </TableRow>
                  {openKey === key ? (
                    <TableRow>
                      <TableCell colSpan={COLUMNS.length} className="whitespace-normal">
                        <KanitListesi items={item.kanitlar} />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
    </Card>
  );
}
