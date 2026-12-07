"use client";

import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  useBaslatEkstruzyonMutation,
  useDurdurEkstruzyonMutation,
  useGetEkstruzyonQuery,
} from '@/integrations/endpoints/admin/erp/ekstruzyon_admin.endpoints';

const kg = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 });
const dateTime = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short' });
const formatDay = (date: string | null) => date ? shortDate.format(new Date(date + 'T12:00:00+03:00')) : 'Tarih planlanmadı';
const maxMiktar = 99_999_999.9999;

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
  const [secim, setSecim] = useState<{ granulId: string; id: string } | null>(null);
  const [bitirId, setBitirId] = useState<string | null>(null);
  const [formul, setFormul] = useState('');
  const [islemHatasi, setIslemHatasi] = useState<string | null>(null);
  const secilen = data?.oneriler.find((row) => row.id === secim?.granulId);
  const aktif = data?.aktif;
  const calisan = data?.oneriler.find((row) => row.id === aktif?.granulId);
  const formulSayisi = Number(formul);
  const toplamKg = calisan?.formulKg && Number.isSafeInteger(formulSayisi) && formulSayisi > 0
    ? Number((calisan.formulKg * formulSayisi).toFixed(4)) : null;
  const kaydedilebilir = bitirId === aktif?.id && calisan && !calisan.engel && toplamKg && toplamKg <= maxMiktar;

  async function baslatmayiOnayla() {
    if (!secim || baslatma.isLoading) return;
    try {
      await baslat(secim).unwrap();
      toast.success('Ekstrüzyon başlatıldı.');
      setSecim(null);
      void refetch();
    } catch (error) {
      setIslemHatasi(errorText(error));
      void refetch();
    }
  }

  async function durdurmayiOnayla() {
    if (!kaydedilebilir || !aktif || !calisan?.receteId || !calisan.formulKg || durdurma.isLoading) return;
    try {
      const row = await durdur({ id: aktif.id, formulSayisi, receteId: calisan.receteId, formulKg: calisan.formulKg }).unwrap();
      toast.success(`${kg.format(row.toplamKg ?? 0)} kg üretim stoğa işlendi.`);
      setBitirId(null);
      void refetch();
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

      {aktif && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div>
          <p className="font-semibold">{calisan?.ad ?? 'Granül üretimi'} çalışıyor</p>
          <p className="text-sm text-muted-foreground">{dateTime.format(new Date(aktif.baslangic))}</p>
        </div>
        <Button onClick={() => { setFormul(''); setIslemHatasi(null); setBitirId(aktif.id); void refetch(); }}>
          Durdur ve kaydet
        </Button>
      </div>}

      {data.plan.hesaplanamayan.length > 0 && <div className="space-y-1 rounded-lg border border-amber-500/60 bg-amber-500/10 p-3 text-sm">
        <p className="font-semibold">İhtiyacı tam hesaplanamayan paspas emirleri</p>
        <ul className="list-inside list-disc">
          {data.plan.hesaplanamayan.map((entry) => <li key={entry.emirNo}>{entry.emirNo} · {entry.neden}</li>)}
        </ul>
      </div>}

      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {data.oneriler.map((row) => <Card key={row.id}>
          <CardHeader>
            <CardTitle className="text-base">{row.ad}</CardTitle>
            <p className="text-sm text-muted-foreground">{row.kod}</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div><dt>Toplam ihtiyaç</dt><dd className="font-semibold">{kg.format(row.toplamIhtiyacKg)} kg</dd></div>
              <div><dt>Kullanılabilir stok</dt><dd className="font-semibold">{kg.format(row.kullanilabilirStokKg)} kg</dd></div>
              <div><dt>Net açık</dt><dd className="font-semibold">{kg.format(row.netAcikKg)} kg</dd></div>
            </dl>
            {row.ilkAcik && <p className="text-sm">
              İlk açık · {row.ilkAcik.emirNo} · {formatDay(row.ilkAcik.tarih)} · {kg.format(row.ilkAcik.acikKg)} kg
            </p>}
            {row.engel && <p className="text-sm text-muted-foreground">{nedenler[row.engel]}</p>}
            <Button className="w-full sm:w-auto" disabled={!data.hat || !!aktif || baslatma.isLoading}
              aria-label={`${row.ad} başlat`}
              onClick={() => { setIslemHatasi(null); setSecim({ granulId: row.id, id: crypto.randomUUID() }); }}>
              Başlat
            </Button>
          </CardContent>
        </Card>)}
        {data.oneriler.length === 0 && <p>Tanımlı aktif granül kartı yok.</p>}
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

      <Sheet open={!!secim} onOpenChange={(open) => { if (!open && !baslatma.isLoading) setSecim(null); }}>
        <SheetContent>
          <SheetHeader><SheetTitle>Ekstrüzyonu başlat</SheetTitle></SheetHeader>
          <SheetBody className="space-y-3">
            <p>{secilen?.ad}</p>
            {secilen?.engel && <p className="text-sm text-muted-foreground">{nedenler[secilen.engel]} Stok kaydı için bu bilgi gerekiyor.</p>}
            {islemHatasi && <p role="alert" className="text-sm text-destructive">{islemHatasi}</p>}
          </SheetBody>
          <SheetFooter>
            <Button variant="outline" disabled={baslatma.isLoading} onClick={() => setSecim(null)}>Vazgeç</Button>
            <Button disabled={!secilen || baslatma.isLoading || !!aktif} onClick={() => void baslatmayiOnayla()}>Başlat</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={!!bitirId} onOpenChange={(open) => { if (!open && !durdurma.isLoading) setBitirId(null); }}>
        <SheetContent>
          <SheetHeader><SheetTitle>Ekstrüzyon üretimini kaydet</SheetTitle></SheetHeader>
          <SheetBody className="space-y-3">
            <p>{calisan?.ad}</p>
            {calisan?.engel && <p role="alert" className="text-sm text-destructive">{nedenler[calisan.engel]}</p>}
            {!aktif && <p role="status">Bu üretim artık açık görünmüyor.</p>}
            {islemHatasi && <p role="alert" className="text-sm text-destructive">{islemHatasi}</p>}
            <div className="space-y-1">
              <Label htmlFor="formul-sayisi">Üretilen formül sayısı</Label>
              <Input id="formul-sayisi" type="number" step={1} min={1} inputMode="numeric"
                value={formul} onChange={(event) => setFormul(event.target.value)} />
            </div>
            {calisan?.formulKg && <p className="text-sm">Bir formül · {kg.format(calisan.formulKg)} kg</p>}
            {toplamKg !== null && <p className="font-semibold">Stok girişi · {kg.format(toplamKg)} kg</p>}
          </SheetBody>
          <SheetFooter>
            <Button variant="outline" disabled={durdurma.isLoading} onClick={() => setBitirId(null)}>Vazgeç</Button>
            <Button disabled={!kaydedilebilir || durdurma.isLoading} onClick={() => void durdurmayiOnayla()}>Durdur ve stoğa işle</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </section>
  );
}
