'use client';

import { useDeferredValue, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FlaskConical, Plus, RefreshCcw, Search } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';

const SANDBOX_DURUMLARI = {
  bekliyor: 'Bekliyor',
  uygulaniyor: 'Uygulanıyor',
  gecti: 'Geçti',
  kaldi: 'Kaldı',
  engelli: 'Engelli',
} as const;

type SandboxDurum = keyof typeof SANDBOX_DURUMLARI;
type SandboxSonucDurumu = Exclude<SandboxDurum, 'bekliyor'>;

const SANDBOX_GECISLERI: Record<SandboxDurum, readonly SandboxSonucDurumu[]> = {
  bekliyor: ['uygulaniyor', 'engelli'],
  uygulaniyor: ['gecti', 'kaldi', 'engelli'],
  gecti: ['uygulaniyor'],
  kaldi: ['uygulaniyor'],
  engelli: ['uygulaniyor'],
};

const DURUM_SINIF: Record<SandboxDurum, string> = {
  bekliyor: 'border-border bg-muted text-muted-foreground',
  uygulaniyor: 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  gecti: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  kaldi: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
  engelli: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
};

type SandboxPlan = {
  baslik: string;
  kapsam: string;
  adimlar: string;
  beklenen: string;
  notId: string | null;
};

type SandboxSatir = {
  id: string;
  baslik: string;
  kapsam: string;
  durum: SandboxDurum;
  surum: number;
  notId: string | null;
  olusturan: string | null;
  guncellendi: string;
};

type SandboxSonucu = {
  surum: number;
  durum: SandboxSonucDurumu;
  sonuc: string;
  kanit: string;
  uygulayan: string | null;
  uygulamaTarihi: string | null;
  kaydedildi: string;
};

type SandboxDetay = SandboxSatir & SandboxPlan & { sonuclar: SandboxSonucu[] };
type Liste = { items: SandboxSatir[]; total: number };
type SonucFormu = { durum: SandboxSonucDurumu; sonuc: string; kanit: string; uygulamaTarihi: string | null };

const SAYFA_BOYUTU = 20;
const TARIH = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short' });
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const BOS_PLAN: SandboxPlan = { baslik: '', kapsam: '', adimlar: '', beklenen: '', notId: null };

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const msg = data?.error?.message || data?.error || data?.message || 'İşlem tamamlanamadı.';
    throw new Error(String(msg));
  }
  return data as T;
}

export default function SandboxClient() {
  const params = useSearchParams();
  const paramId = params.get('senaryo');
  const [secili, setSecili] = useState<string | null>(paramId && UUID.test(paramId) ? paramId : null);
  const [q, setQ] = useState('');
  const [durum, setDurum] = useState<string>('all');
  const [siralama, setSiralama] = useState<'guncel' | 'eski'>('guncel');
  const [sayfa, setSayfa] = useState(0);
  const [liste, setListe] = useState<Liste | null>(null);
  const [listeHatasi, setListeHatasi] = useState('');
  const [yukleniyor, setYukleniyor] = useState(true);
  const [yenile, setYenile] = useState(0);
  const [yeni, setYeni] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState('');
  const istek = useRef<{ veri: string; id: string } | null>(null);
  const arama = useDeferredValue(q);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      q: arama,
      siralama,
      limit: String(SAYFA_BOYUTU),
      offset: String(sayfa * SAYFA_BOYUTU),
    });
    if (durum !== 'all') query.set('durum', durum);
    setYukleniyor(true);
    setListeHatasi('');
    apiJson<Liste>(`/api/admin/sandbox?${query}`, { signal: controller.signal })
      .then((deger) => { if (!controller.signal.aborted) setListe(deger); })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setListeHatasi(error instanceof Error ? error.message : 'Test senaryoları yüklenemedi.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setYukleniyor(false); });
    return () => controller.abort();
  }, [arama, durum, siralama, sayfa, yenile]);

  function sec(id?: string) {
    setYeni(false);
    setHata('');
    const next = id && UUID.test(id) ? id : null;
    setSecili(next);
    window.history.replaceState(null, '', next ? `/admin/sandbox?senaryo=${next}` : '/admin/sandbox');
  }

  async function olustur(plan: SandboxPlan) {
    if (mesgul) return;
    setMesgul(true);
    setHata('');
    const veri = JSON.stringify(plan);
    if (istek.current?.veri !== veri) istek.current = { veri, id: crypto.randomUUID() };
    try {
      const { id } = await apiJson<{ id: string }>('/api/admin/sandbox', {
        method: 'POST',
        body: JSON.stringify({ ...plan, istekId: istek.current.id }),
      });
      istek.current = null;
      setYenile((n) => n + 1);
      toast.success('Test senaryosu kaydedildi.');
      sec(id);
    } catch (error) {
      setHata(error instanceof Error ? error.message : 'Senaryo kaydedilemedi.');
    } finally {
      setMesgul(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil((liste?.total ?? 0) / SAYFA_BOYUTU));

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-semibold tracking-tight">Sandbox Test Senaryoları</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Yazılım görevlerinin kabul testlerini, uygulama durumlarını ve kanıtlarını izole sandbox kayıtlarıyla izleyin.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setYenile((n) => n + 1)}>
            <RefreshCcw className="mr-1.5 h-4 w-4" /> Yenile
          </Button>
          <Button type="button" size="sm" onClick={() => { sec(); setYeni(true); }}>
            <Plus className="mr-1.5 h-4 w-4" /> Yeni senaryo
          </Button>
        </div>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Senaryo başlığı veya modül ara…"
              value={q}
              onChange={(event) => { setQ(event.target.value.slice(0, 100)); setSayfa(0); }}
            />
          </div>
          <Select value={durum} onValueChange={(value) => { setDurum(value); setSayfa(0); }}>
            <SelectTrigger><SelectValue placeholder="Durum" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm durumlar</SelectItem>
              {Object.entries(SANDBOX_DURUMLARI).map(([key, label]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={siralama} onValueChange={(value) => { setSiralama(value as 'guncel' | 'eski'); setSayfa(0); }}>
            <SelectTrigger><SelectValue placeholder="Sıralama" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="guncel">Yeniden eskiye</SelectItem>
              <SelectItem value="eski">Eskiden yeniye</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {listeHatasi ? (
          <div className="p-6 text-sm text-destructive">{listeHatasi}</div>
        ) : yukleniyor && !liste ? (
          <div className="p-6 text-sm text-muted-foreground" role="status">Test senaryoları yükleniyor…</div>
        ) : !liste?.items.length ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Henüz kayıtlı test senaryosu yok.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Test senaryosu</th>
                  <th className="px-4 py-3 font-medium">Modül / Konu</th>
                  <th className="px-4 py-3 font-medium">Durum</th>
                  <th className="px-4 py-3 font-medium">Yazılım Notu</th>
                  <th className="px-4 py-3 font-medium">Güncelleme</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {liste.items.map((kayit) => (
                  <tr key={kayit.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium">
                      <button
                        type="button"
                        className="text-left text-primary hover:underline"
                        onClick={() => sec(kayit.id)}
                      >
                        {kayit.baslik}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{kayit.kapsam || '—'}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className={DURUM_SINIF[kayit.durum]}>
                        {SANDBOX_DURUMLARI[kayit.durum]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {kayit.notId ? (
                        <Link
                          href={`/admin/yazilim-gorevleri?thread=${encodeURIComponent(kayit.notId)}`}
                          className="text-xs text-primary underline"
                        >
                          {kayit.notId.slice(0, 8)}
                        </Link>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{TARIH.format(new Date(kayit.guncellendi))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {liste && liste.total > SAYFA_BOYUTU ? (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Toplam {liste.total} senaryo</span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={sayfa === 0} onClick={() => setSayfa((p) => Math.max(0, p - 1))}>
              Önceki
            </Button>
            <span>Sayfa {sayfa + 1} / {totalPages}</span>
            <Button type="button" variant="outline" size="sm" disabled={sayfa + 1 >= totalPages} onClick={() => setSayfa((p) => p + 1)}>
              Sonraki
            </Button>
          </div>
        </div>
      ) : null}

      <Sheet open={yeni} onOpenChange={(open) => { if (!open) setYeni(false); }}>
        <SheetContent className="sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Yeni test senaryosu</SheetTitle>
            <SheetDescription>İzole sandbox kabul testi adımlarını ve beklenen sonucu tanımlayın.</SheetDescription>
          </SheetHeader>
          <SheetBody className="mt-4">
            <SandboxPlanFormu mesgul={mesgul} hata={hata} kaydet={(plan) => void olustur(plan)} iptal={() => setYeni(false)} />
          </SheetBody>
        </SheetContent>
      </Sheet>

      {secili ? (
        <SandboxDetayPaneli key={secili} id={secili} kapat={() => sec()} onKayit={() => setYenile((n) => n + 1)} />
      ) : null}
    </div>
  );
}

function SandboxPlanFormu({ kayit, mesgul, hata, kaydet, iptal }: {
  kayit?: SandboxDetay;
  mesgul: boolean;
  hata: string;
  kaydet: (plan: SandboxPlan) => void;
  iptal: () => void;
}) {
  const [form, setForm] = useState<SandboxPlan>(() => (kayit ? {
    baslik: kayit.baslik,
    kapsam: kayit.kapsam,
    adimlar: kayit.adimlar,
    beklenen: kayit.beklenen,
    notId: kayit.notId,
  } : BOS_PLAN));

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        kaydet({ ...form, notId: form.notId?.trim() || null });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="sb-baslik">Senaryo başlığı</Label>
        <Input
          id="sb-baslik"
          required
          minLength={2}
          maxLength={200}
          disabled={mesgul}
          value={form.baslik}
          onChange={(e) => setForm((f) => ({ ...f, baslik: e.target.value }))}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sb-kapsam">Modül veya konu</Label>
          <Input
            id="sb-kapsam"
            maxLength={100}
            disabled={mesgul}
            value={form.kapsam}
            onChange={(e) => setForm((f) => ({ ...f, kapsam: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sb-not">Yazılım Notu UUID (isteğe bağlı)</Label>
          <Input
            id="sb-not"
            placeholder="0320343c-4ba0-..."
            disabled={mesgul}
            value={form.notId ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, notId: e.target.value || null }))}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sb-adimlar">Test adımları</Label>
        <Textarea
          id="sb-adimlar"
          required
          rows={6}
          maxLength={10000}
          disabled={mesgul}
          value={form.adimlar}
          onChange={(e) => setForm((f) => ({ ...f, adimlar: e.target.value }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sb-beklenen">Beklenen sonuç</Label>
        <Textarea
          id="sb-beklenen"
          rows={4}
          maxLength={5000}
          disabled={mesgul}
          value={form.beklenen}
          onChange={(e) => setForm((f) => ({ ...f, beklenen: e.target.value }))}
        />
      </div>
      {hata ? <p role="alert" className="text-sm text-destructive">{hata}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={mesgul || form.baslik.trim().length < 2 || !form.adimlar.trim()}>
          Senaryoyu kaydet
        </Button>
        <Button type="button" variant="outline" disabled={mesgul} onClick={iptal}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}

function SandboxDetayPaneli({ id, kapat, onKayit }: { id: string; kapat: () => void; onKayit: () => void }) {
  const [kayit, setKayit] = useState<SandboxDetay | null>(null);
  const [hata, setHata] = useState('');
  const [islemHatasi, setIslemHatasi] = useState('');
  const [mesgul, setMesgul] = useState(false);
  const [duzenle, setDuzenle] = useState(false);
  const [guncelle, setGuncelle] = useState(0);
  const yol = `/api/admin/sandbox/${id}`;

  useEffect(() => {
    const controller = new AbortController();
    apiJson<SandboxDetay>(yol, { signal: controller.signal })
      .then((veri) => { if (!controller.signal.aborted) { setKayit(veri); setHata(''); } })
      .catch((error) => { if (!controller.signal.aborted) setHata(error instanceof Error ? error.message : 'Senaryo okunamadı.'); });
    return () => controller.abort();
  }, [yol, guncelle]);

  async function kaydet(form: SandboxPlan | SonucFormu) {
    if (mesgul || !kayit) return;
    setMesgul(true);
    setIslemHatasi('');
    const plan = 'baslik' in form;
    try {
      await apiJson(plan ? yol : `${yol}/sonuclar`, {
        method: plan ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...form, surum: kayit.surum }),
      });
      const guncel = await apiJson<SandboxDetay>(yol);
      setKayit(guncel);
      setDuzenle(false);
      onKayit();
      toast.success(plan ? 'Senaryo güncellendi.' : 'Test sonucu kaydedildi.');
    } catch (error) {
      setIslemHatasi(error instanceof Error ? error.message : 'İşlem kaydedilemedi.');
    } finally {
      setMesgul(false);
    }
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) kapat(); }}>
      <SheetContent className="sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{kayit?.baslik ?? 'Test senaryosu'}</SheetTitle>
          <SheetDescription>{kayit?.kapsam || 'Sandbox kabul testi detayı ve kanıt geçmişi'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="mt-4 space-y-4">
          {hata ? (
            <p className="text-sm text-destructive">{hata}</p>
          ) : !kayit ? (
            <p className="text-sm text-muted-foreground" role="status">Senaryo yükleniyor…</p>
          ) : duzenle ? (
            <SandboxPlanFormu
              kayit={kayit}
              mesgul={mesgul}
              hata={islemHatasi}
              kaydet={(form) => void kaydet(form)}
              iptal={() => setDuzenle(false)}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <Badge variant="outline" className={DURUM_SINIF[kayit.durum]}>
                  {SANDBOX_DURUMLARI[kayit.durum]}
                </Badge>
                {kayit.olusturan ? <span>Kaydeden: {kayit.olusturan}</span> : null}
                {kayit.notId ? (
                  <Link
                    className="text-primary underline"
                    href={`/admin/yazilim-gorevleri?thread=${encodeURIComponent(kayit.notId)}`}
                  >
                    İlgili yazılımcı notu
                  </Link>
                ) : null}
              </div>

              <Card className="space-y-3 p-4">
                <div>
                  <h4 className="text-xs font-semibold uppercase text-muted-foreground">Test adımları</h4>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{kayit.adimlar}</p>
                </div>
                {kayit.beklenen ? (
                  <div>
                    <h4 className="text-xs font-semibold uppercase text-muted-foreground">Beklenen sonuç</h4>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{kayit.beklenen}</p>
                  </div>
                ) : null}
                {kayit.durum === 'bekliyor' ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => { setIslemHatasi(''); setDuzenle(true); }}>
                    Planı düzenle
                  </Button>
                ) : null}
              </Card>

              <Card className="space-y-3 p-4">
                <h3 className="text-sm font-semibold">Test uygulaması</h3>
                <SandboxSonucFormu
                  key={kayit.surum}
                  kayit={kayit}
                  mesgul={mesgul}
                  hata={islemHatasi}
                  kaydet={(form) => void kaydet(form)}
                />
                {islemHatasi ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => { setIslemHatasi(''); setGuncelle((n) => n + 1); }}>
                    Güncel kaydı oku
                  </Button>
                ) : null}
              </Card>

              {kayit.sonuclar.length > 0 ? (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">Test geçmişi</h3>
                  {kayit.sonuclar.map((sonuc) => (
                    <Card key={sonuc.surum} className="space-y-2 p-4">
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <Badge variant="outline" className={DURUM_SINIF[sonuc.durum]}>
                          {SANDBOX_DURUMLARI[sonuc.durum]}
                        </Badge>
                        <span>{TARIH.format(new Date(sonuc.uygulamaTarihi ?? sonuc.kaydedildi))}</span>
                        {sonuc.uygulayan ? <span>Kaydeden: {sonuc.uygulayan}</span> : null}
                      </div>
                      {sonuc.sonuc ? (
                        <div>
                          <h4 className="text-xs font-semibold uppercase text-muted-foreground">Sonuç</h4>
                          <p className="mt-0.5 whitespace-pre-wrap text-sm">{sonuc.sonuc}</p>
                        </div>
                      ) : null}
                      {sonuc.kanit ? (
                        <div>
                          <h4 className="text-xs font-semibold uppercase text-muted-foreground">Kanıt</h4>
                          <p className="mt-0.5 whitespace-pre-wrap text-sm font-mono text-xs">{sonuc.kanit}</p>
                        </div>
                      ) : null}
                    </Card>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function SandboxSonucFormu({ kayit, mesgul, hata, kaydet }: {
  kayit: SandboxDetay;
  mesgul: boolean;
  hata: string;
  kaydet: (sonuc: SonucFormu) => void;
}) {
  const gecisler = SANDBOX_GECISLERI[kayit.durum];
  const [durum, setDurum] = useState<SandboxSonucDurumu>(gecisler[0]);
  const [sonuc, setSonuc] = useState('');
  const [kanit, setKanit] = useState('');
  const [tarih, setTarih] = useState('');

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        kaydet({ durum, sonuc, kanit, uygulamaTarihi: tarih || null });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Yeni durum</Label>
          <Select value={durum} onValueChange={(v) => setDurum(v as SandboxSonucDurumu)} disabled={mesgul}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {gecisler.map((deger) => (
                <SelectItem key={deger} value={deger}>{SANDBOX_DURUMLARI[deger]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sb-tarih">Uygulama tarihi</Label>
          <Input id="sb-tarih" type="date" disabled={mesgul} value={tarih} onChange={(e) => setTarih(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sb-sonuc">{durum === 'engelli' ? 'Engelin nedeni' : 'Sonuç notu'}</Label>
        <Textarea
          id="sb-sonuc"
          rows={3}
          required={durum !== 'uygulaniyor'}
          maxLength={8000}
          disabled={mesgul}
          value={sonuc}
          onChange={(e) => setSonuc(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sb-kanit">Kanıt veya kayıt referansı</Label>
        <Textarea
          id="sb-kanit"
          rows={3}
          maxLength={4000}
          disabled={mesgul}
          value={kanit}
          onChange={(e) => setKanit(e.target.value)}
        />
      </div>
      {hata ? <p role="alert" className="text-sm text-destructive">{hata}</p> : null}
      <Button type="submit" size="sm" disabled={mesgul || (durum !== 'uygulaniyor' && !sonuc.trim())}>
        Durumu kaydet
      </Button>
    </form>
  );
}
