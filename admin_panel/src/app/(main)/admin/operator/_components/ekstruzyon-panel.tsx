"use client";

import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  ekstruzyonApi,
  useBaslatEkstruzyonMutation,
  useDurdurEkstruzyonMutation,
  useGetEkstruzyonQuery,
} from '@/integrations/endpoints/admin/erp/ekstruzyon_admin.endpoints';

import { useAppDispatch } from '@/stores/hooks';
import { aktifGranuluOneAl, uretimToplamiKg } from './ekstruzyon-gorunum';

const kg = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dateTime = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short' });
const formatDay = (date: string | null) => date ? shortDate.format(new Date(date + 'T12:00:00+03:00')) : 'Tarih planlanmadı';
const anaDugme = 'min-h-12 w-full rounded-xl text-base font-bold sm:w-auto';

const nedenler: Record<string, string> = {
  aktif_recete_yok: 'Bu granüle bağlı aktif üretim reçetesi yok.',
  birden_fazla_recete: 'Bu granüle birden fazla aktif reçete bağlı.',
  recete_kg_hesabi_yok: 'Reçetedeki malzemelerin tamamı kilogram olarak hesaplanamıyor.',
  granul_kg_donusumu_yok: 'Granülün kilogram dönüşümü eksik.',
  stok_takibi_kapali: 'Bu granül kartında stok takibi kapalı.',
  ekstruzyon_formulu_degisti: 'Reçete değişti. Güncellenen formül miktarını kontrol edin.',
  ekstruzyon_zaten_calisiyor: 'Ekstrüzyon hattında bir granül zaten çalışıyor.',
  ekstruzyon_kaydi_degisti: 'Üretim kaydı değişti. Güncel durumu kontrol edin.',
  ekstruzyon_hatti_yok: 'Aktif ekstrüzyon hattı bulunamadı.',
  granul_bulunamadi: 'Aktif granül kartı bulunamadı.',
  ekstruzyon_miktari_gecersiz: 'Hesaplanan miktar stok kaydı sınırını aşıyor.',
};

function errorText(error: unknown) {
  const request = error as { data?: { error?: { message?: string } } } | undefined;
  return nedenler[request?.data?.error?.message ?? ''] ?? 'İşlem tamamlanamadı. Yeniden deneyin.';
}

export function EkstruzyonPanel() {
  const { data, isLoading, isError, refetch } = useGetEkstruzyonQuery(undefined, {
    pollingInterval: 30_000, refetchOnFocus: true, refetchOnReconnect: true,
  });
  const [baslat, baslatma] = useBaslatEkstruzyonMutation();
  const [durdur, durdurma] = useDurdurEkstruzyonMutation();
  const dispatch = useAppDispatch();
  const [baslatmaHatasi, setBaslatmaHatasi] = useState<string | null>(null);
  const [bitirId, setBitirId] = useState<string | null>(null);
  const [formul, setFormul] = useState('');
  const [islemHatasi, setIslemHatasi] = useState<string | null>(null);
  const aktif = data?.aktif;
  const calisan = data?.oneriler.find((row) => row.id === aktif?.granulId);
  const formulSayisi = Number(formul);
  const toplamKg = uretimToplamiKg(formulSayisi, calisan?.formulKg);
  const kaydedilebilir = bitirId === aktif?.id && calisan && !calisan.engel && toplamKg !== null;

  async function baslatmayiOnayla(granulId: string) {
    if (!data?.hat || aktif || baslatma.isLoading) return;
    setBaslatmaHatasi(null);
    try {
      const row = await baslat({ granulId, id: crypto.randomUUID() }).unwrap();
      dispatch(ekstruzyonApi.util.updateQueryData('getEkstruzyon', undefined, (draft) => {
        if (!row.bitis && !draft.aktif && !draft.sonKayitlar.some(({ id }) => id === row.id)) {
          draft.aktif = row;
        }
      }));
      toast.success('Ekstrüzyon başlatıldı.');
    } catch (error) {
      setBaslatmaHatasi(errorText(error));
    }
  }

  function uretimGir(id: string) {
    setFormul('');
    setIslemHatasi(null);
    setBitirId(id);
    void refetch();
  }

  async function durdurmayiOnayla() {
    if (!kaydedilebilir || !aktif || !calisan?.receteId || !calisan.formulKg || durdurma.isLoading) return;
    try {
      const row = await durdur({ id: aktif.id, formulSayisi, receteId: calisan.receteId, formulKg: calisan.formulKg }).unwrap();
      toast.success(`${kg.format(row.toplamKg ?? 0)} kg üretim stoğa işlendi.`);
      dispatch(ekstruzyonApi.util.updateQueryData('getEkstruzyon', undefined, (draft) => {
        if (row.bitis && draft.aktif?.id === row.id) draft.aktif = null;
      }));
      setBitirId(null);
    } catch (error) {
      setIslemHatasi(errorText(error));
      void refetch();
    }
  }

  if (isLoading) return <p role="status">Ekstrüzyon planı yükleniyor…</p>;
  if (!data) return <div role="alert" className="space-y-2">
    <p>Ekstrüzyon planı açılmadı.</p>
    <Button variant="outline" onClick={() => void refetch()}>Yeniden dene</Button>
  </div>;

  return (
    <section aria-labelledby="ekstruzyon-baslik" className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ekstruzyon-baslik" className="text-xl font-semibold">Ekstrüzyon</h2>
          <p className="text-sm text-muted-foreground">{data.hat?.ad ?? 'Aktif ekstrüzyon hattı bulunamadı.'}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Planı yenile</Button>
      </header>

      {isError && <p role="alert" className="text-sm text-destructive">Plan yenilenemedi. Son alınan değerler gösteriliyor.</p>}

      {baslatmaHatasi && <p role="alert" className="text-sm text-destructive">{baslatmaHatasi}</p>}

      {data.plan.hesaplanamayan.length > 0 && <div className="space-y-1 rounded-lg border border-amber-500/60 bg-amber-500/10 p-3 text-sm">
        <p className="font-semibold">İhtiyacı tam hesaplanamayan paspas emirleri</p>
        <ul className="list-inside list-disc">
          {data.plan.hesaplanamayan.map((entry) => <li key={entry.emirNo}>{entry.emirNo} · {entry.neden}</li>)}
        </ul>
      </div>}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {aktif && !calisan && <Card className="border-primary shadow-lg">
          <CardHeader>
            <Badge className="w-fit">Çalışıyor</Badge>
            <CardTitle className="text-xl font-black">Granül üretimi</CardTitle>
            <p className="text-sm text-muted-foreground">Başlangıç · {dateTime.format(new Date(aktif.baslangic))}</p>
          </CardHeader>
          <CardContent>
            <Button className={anaDugme} onClick={() => uretimGir(aktif.id)}>Üretim Gir</Button>
          </CardContent>
        </Card>}
        {aktifGranuluOneAl(data.oneriler, aktif?.granulId).map((row) => {
          const calisanKayit = aktif?.granulId === row.id ? aktif : null;
          return <Card key={row.id} className={calisanKayit ? 'min-w-0 border-primary shadow-lg' : 'min-w-0'}>
            <CardHeader>
              {calisanKayit && <Badge className="w-fit">Çalışıyor</Badge>}
              <CardTitle className="break-words text-xl font-black">{row.ad}</CardTitle>
              <p className="text-sm text-muted-foreground">{row.kod}</p>
              {calisanKayit && <p className="text-sm text-muted-foreground">
                Başlangıç · {dateTime.format(new Date(calisanKayit.baslangic))}
              </p>}
            </CardHeader>
            <CardContent className="space-y-3">
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div><dt className="text-sm">Toplam ihtiyaç</dt><dd className="break-words text-lg font-bold tabular-nums">{kg.format(row.toplamIhtiyacKg)} kg</dd></div>
                <div><dt className="text-sm">Kullanılabilir stok</dt><dd className="break-words text-lg font-bold tabular-nums">{kg.format(row.kullanilabilirStokKg)} kg</dd></div>
                <div><dt className="text-sm">Net açık</dt><dd className="break-words text-lg font-bold tabular-nums">{kg.format(row.netAcikKg)} kg</dd></div>
              </dl>
              {row.ilkAcik && <p className="text-sm">
                İlk açık · {row.ilkAcik.emirNo} · {formatDay(row.ilkAcik.tarih)} · {kg.format(row.ilkAcik.acikKg)} kg
              </p>}
              {row.engel && <p className="text-sm text-muted-foreground">{nedenler[row.engel]}</p>}
              {calisanKayit
                ? <Button className={anaDugme} onClick={() => uretimGir(calisanKayit.id)}>Üretim Gir</Button>
                : <Button className={anaDugme} disabled={!data.hat || !!aktif || baslatma.isLoading}
                    aria-label={`${row.ad} başlat`} onClick={() => void baslatmayiOnayla(row.id)}>Başlat</Button>}
            </CardContent>
          </Card>;
        })}
        {data.oneriler.length === 0 && !aktif && <p>Tanımlı aktif granül kartı yok.</p>}
      </div>

      {data.sonKayitlar.length > 0 && <section aria-labelledby="ekstruzyon-gecmis" className="space-y-2">
        <h3 id="ekstruzyon-gecmis" className="font-semibold">Son üretimler</h3>
        <ul className="space-y-2">
          {data.sonKayitlar.map((row) => <li key={row.id} className="rounded-lg border p-3 text-sm">
            <p className="font-medium">{data.oneriler.find((granul) => granul.id === row.granulId)?.ad ?? 'Granül'}</p>
            <p>{row.formulSayisi} formül × {kg.format(row.formulKg ?? 0)} kg = {kg.format(row.toplamKg ?? 0)} kg</p>
            {row.bitis && <p className="text-muted-foreground">{dateTime.format(new Date(row.bitis))}</p>}
          </li>)}
        </ul>
      </section>}

      <Sheet open={!!bitirId} onOpenChange={(open) => { if (!open && !durdurma.isLoading) setBitirId(null); }}>
        <SheetContent>
          <SheetHeader><SheetTitle>Ekstrüzyon üretimini kaydet</SheetTitle></SheetHeader>
          <SheetBody className="space-y-3">
            <p>{calisan?.ad}</p>
            {calisan?.engel && <p role="alert" className="text-sm text-destructive">{nedenler[calisan.engel]}</p>}
            {bitirId !== aktif?.id && <p role="status">Bu üretim artık açık görünmüyor.</p>}
            {aktif && !calisan && <p role="alert">Aktif granülün reçete bilgisi bulunamadı.</p>}
            {islemHatasi && <p role="alert" className="text-sm text-destructive">{islemHatasi}</p>}
            <div className="space-y-1">
              <Label htmlFor="formul-sayisi">Üretilen formül sayısı</Label>
              <Input id="formul-sayisi" type="number" step={1} min={1} max={99_999_999} inputMode="numeric"
                value={formul} onChange={(event) => setFormul(event.target.value)} />
            </div>
            {calisan?.formulKg && <p className="text-sm">Bir formül · {kg.format(calisan.formulKg)} kg</p>}
            <div aria-live="polite">
              {formul && calisan?.formulKg && toplamKg === null && <p className="text-sm text-destructive">
                Stok kaydı sınırını aşmayan, pozitif bir tam sayı girin.
              </p>}
              {toplamKg !== null && calisan?.formulKg && <div>
                <p className="text-sm">{formulSayisi} formül × {kg.format(calisan.formulKg)} kg</p>
                <p className="text-3xl font-black tabular-nums">{kg.format(toplamKg)} kg</p>
              </div>}
            </div>
          </SheetBody>
          <SheetFooter>
            <Button variant="outline" disabled={durdurma.isLoading} onClick={() => setBitirId(null)}>Vazgeç</Button>
            <Button className={anaDugme} disabled={!kaydedilebilir || durdurma.isLoading} onClick={() => void durdurmayiOnayla()}>Durdur ve stoğa işle</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </section>
  );
}
