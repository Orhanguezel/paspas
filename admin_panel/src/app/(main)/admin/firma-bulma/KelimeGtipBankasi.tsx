'use client';

import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Download, Plus, RefreshCcw, Search, Upload, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

type KelimeSinifi = 'olumlu' | 'kosullu' | 'yakin' | 'eleme';
type BirincilYontem = 'kelime' | 'gtip' | 'birlikte';

type KelimeKaydi = {
  id: string;
  kelimeId: string;
  urunGrubu: string;
  dil: string;
  kelime: string;
  sinif: KelimeSinifi;
  oncelik: string;
  altGrup: string;
  eslesmeKurali: string;
  kaynakDurum: string;
  aktif: boolean;
  updatedAt: string;
};

type GtipStratejiKaydi = {
  id: string;
  urunGrubu: string;
  birincilYontem: BirincilYontem;
  birincilHs: string[];
  ikincilHs: string[];
  baglamTerimleri: string[];
  elemeTerimleri: string[];
  notlar: string;
  aktif: boolean;
};

type ExcelOnizleme = {
  sekmeler: { kelimeSekmesi: string | null; gtipSekmesi: string | null };
  ozet: {
    toplamGecerli: number;
    yeni: number;
    guncellenecek: number;
    degismeyen: number;
    dosyaIciMukerrer: number;
    gecersiz: number;
    dilSayisi: number;
    gtipStratejiSayisi: number;
  };
  grupDagilimi: Record<string, number>;
  hatalar: Array<{ satirNo: number; neden: string }>;
};

type UrunEslesmesi = 'hedef' | 'kosullu' | 'yakin' | 'elendi' | 'yok';

type EslesmeSonucu = {
  urunEslesmesi: UrunEslesmesi;
  incelemeGerekli: boolean;
  urunGrubu: string | null;
  eslesenKelimeler: string[];
  kosulluKelimeler: string[];
  yakinKelimeler: string[];
  eslesenBaglamlar: string[];
  eslesenHs: string | null;
  hsOnceligi: 'birincil' | 'ikincil' | null;
  elenenTerimler: string[];
  neden: string;
  aktifKelimeSayisi: number;
  aktifStratejiSayisi: number;
};

const ESLESME_ETIKET: Record<UrunEslesmesi, string> = {
  hedef: 'Hedef ürün',
  kosullu: 'Koşullu aday, doğrulama gerekli',
  yakin: 'Yakın segment, hedef ürün değil',
  elendi: 'Elendi',
  yok: 'Eşleşme yok',
};

const SINIF_ETIKET: Record<KelimeSinifi, string> = {
  olumlu: 'Olumlu',
  kosullu: 'Koşullu',
  yakin: 'Yakın',
  eleme: 'Eleme',
};

const YONTEM_ETIKET: Record<BirincilYontem, string> = {
  kelime: 'Anahtar kelime birincil',
  gtip: 'GTİP/HS birincil + bağlam',
  birlikte: 'HS + kelime birlikte',
};

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'include', cache: 'no-store', ...init });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(data?.error?.message || data?.error || 'İşlem başarısız.');
  }
  return data as T;
}

export default function KelimeGtipBankasi() {
  const [items, setItems] = useState<KelimeKaydi[]>([]);
  const [total, setTotal] = useState(0);
  const [gruplar, setGruplar] = useState<Array<{ urunGrubu: string; toplam: number; aktif: number }>>([]);
  const [diller, setDiller] = useState<string[]>([]);
  const [stratejiler, setStratejiler] = useState<GtipStratejiKaydi[]>([]);
  const [loading, setLoading] = useState(true);

  const [urunGrubu, setUrunGrubu] = useState('all');
  const [dil, setDil] = useState('all');
  const [sinif, setSinif] = useState('all');
  const [aktif, setAktif] = useState<'all' | 'true' | 'false'>('all');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 50;

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ExcelOnizleme | null>(null);
  const [busyUpload, setBusyUpload] = useState(false);

  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({
    kelimeId: '', urunGrubu: 'Promats', dil: 'TR', kelime: '',
    sinif: 'olumlu' as KelimeSinifi, oncelik: 'yuksek', altGrup: '', eslesmeKurali: '', kaynakDurum: 'manuel',
  });

  const [testGrup, setTestGrup] = useState('all');
  const [testAciklama, setTestAciklama] = useState('');
  const [testHs, setTestHs] = useState('');
  const [testSonuc, setTestSonuc] = useState<EslesmeSonucu | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ aktif, limit: String(limit), offset: String(offset) });
      if (urunGrubu !== 'all') qs.set('urunGrubu', urunGrubu);
      if (dil !== 'all') qs.set('dil', dil);
      if (sinif !== 'all') qs.set('sinif', sinif);
      if (q.trim()) qs.set('q', q.trim());

      const [kwRes, stratRes] = await Promise.all([
        apiJson<{ items: KelimeKaydi[]; total: number; gruplar: typeof gruplar; diller: string[] }>(
          `/api/admin/firma-bulma/kelime-bankasi?${qs}`,
        ),
        apiJson<{ items: GtipStratejiKaydi[] }>('/api/admin/firma-bulma/gtip-stratejileri'),
      ]);
      setItems(kwRes.items);
      setTotal(kwRes.total);
      setGruplar(kwRes.gruplar);
      setDiller(kwRes.diller);
      setStratejiler(stratRes.items);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Sözlük yüklenemedi.');
    } finally {
      setLoading(false);
    }
  }, [urunGrubu, dil, sinif, aktif, q, offset]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handlePreview(file: File) {
    setSelectedFile(file);
    setBusyUpload(true);
    setPreview(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const data = await apiJson<ExcelOnizleme>('/api/admin/firma-bulma/kelime-bankasi/excel-onizle', {
        method: 'POST',
        body: fd,
      });
      setPreview(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Excel önizlenemedi.');
    } finally {
      setBusyUpload(false);
    }
  }

  async function handleImport() {
    if (!selectedFile) return;
    setBusyUpload(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await apiJson<{ eklenen: number; guncellenen: number; degismeyen: number; gtipGuncellenen: number }>(
        '/api/admin/firma-bulma/kelime-bankasi/excel-yukle',
        { method: 'POST', body: fd },
      );
      toast.success(`Aktarım tamamlandı: ${res.eklenen} yeni, ${res.guncellenen} güncellenen, ${res.degismeyen} değişmeyen, ${res.gtipGuncellenen} GTİP stratejisi.`);
      setPreview(null);
      setSelectedFile(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Excel aktarılamadı.');
    } finally {
      setBusyUpload(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/admin/firma-bulma/kelime-bankasi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newForm),
      });
      toast.success('Anahtar kelime kaydedildi.');
      setShowNew(false);
      setNewForm({ ...newForm, kelimeId: '', kelime: '', altGrup: '', eslesmeKurali: '' });
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Kelime kaydedilemedi.');
    }
  }

  async function handleToggle(item: KelimeKaydi) {
    try {
      await apiJson(`/api/admin/firma-bulma/kelime-bankasi/${item.id}/aktif`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aktif: !item.aktif }),
      });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, aktif: !item.aktif } : x)));
      toast.success(item.aktif ? 'Kayıt pasife alındı.' : 'Kayıt aktifleştirildi.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Durum güncellenemedi.');
    }
  }

  async function handleTestMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!testAciklama.trim()) return;
    try {
      const res = await apiJson<EslesmeSonucu>('/api/admin/firma-bulma/kelime-bankasi/test-eslesme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urunGrubu: testGrup === 'all' ? undefined : testGrup,
          aciklama: testAciklama,
          hsCode: testHs,
        }),
      });
      setTestSonuc(res);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Eşleşme testi çalışmadı.');
    }
  }

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-semibold">Anahtar Kelime ve GTİP Bankası</h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              CRM Araştırmacısı ve Firma Bulma tarafından çalışma anında kullanılan ortak araştırma sözlüğü. Yüklemeler CRM firmalarını veya ticari ürün GTİP kartlarını değiştirmez.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted">
              <Upload className="h-3.5 w-3.5" />
              Excel Yükle / Önizle (.xlsx)
              <input
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handlePreview(file);
                  e.target.value = '';
                }}
              />
            </label>
            <Button type="button" variant="outline" size="sm" asChild>
              <a href="/api/admin/firma-bulma/kelime-bankasi/disa-aktar">
                <Download className="mr-1.5 h-3.5 w-3.5" /> Dışa Aktar (.xlsx)
              </a>
            </Button>
            <Button type="button" size="sm" onClick={() => setShowNew((v) => !v)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Kelime Ekle
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {gruplar.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {gruplar.map((g) => (
              <Badge key={g.urunGrubu} variant="secondary" className="text-xs">
                {g.urunGrubu}: {g.aktif}/{g.toplam} aktif
              </Badge>
            ))}
          </div>
        ) : null}
      </Card>

      {preview ? (
        <Card className="border-primary/40 bg-primary/5 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Excel Önizleme: {selectedFile?.name}</h3>
              <p className="text-xs text-muted-foreground">
                Sekmeler: {preview.sekmeler.kelimeSekmesi ?? '—'} · GTİP: {preview.sekmeler.gtipSekmesi ?? 'yok'}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={busyUpload} onClick={() => void handleImport()}>
                Veritabanına Aktar ({preview.ozet.yeni} yeni, {preview.ozet.guncellenecek} güncelleme)
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => { setPreview(null); setSelectedFile(null); }}>
                Vazgeç
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded border bg-background p-2">Geçerli: <strong>{preview.ozet.toplamGecerli}</strong></div>
            <div className="rounded border bg-background p-2">Yeni: <strong>{preview.ozet.yeni}</strong></div>
            <div className="rounded border bg-background p-2">Dosya İçi Mükerrer: <strong>{preview.ozet.dosyaIciMukerrer}</strong></div>
            <div className="rounded border bg-background p-2">Dil Sayısı: <strong>{preview.ozet.dilSayisi}</strong></div>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {Object.entries(preview.grupDagilimi).map(([k, v]) => (
              <Badge key={k} variant="outline">{k}: {v}</Badge>
            ))}
          </div>
          {preview.hatalar.length > 0 ? (
            <div className="rounded border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
              {preview.hatalar.slice(0, 5).map((h) => (
                <div key={h.satirNo}>Satır {h.satirNo}: {h.neden}</div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {showNew ? (
        <Card className="p-4">
          <form className="grid gap-3 md:grid-cols-4" onSubmit={(e) => void handleCreate(e)}>
            <div className="space-y-1">
              <Label>Ürün Grubu</Label>
              <Input required value={newForm.urunGrubu} onChange={(e) => setNewForm({ ...newForm, urunGrubu: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Dil</Label>
              <Input required value={newForm.dil} onChange={(e) => setNewForm({ ...newForm, dil: e.target.value })} />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label>Özgün Anahtar Kelime</Label>
              <Input required value={newForm.kelime} onChange={(e) => setNewForm({ ...newForm, kelime: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Sınıf</Label>
              <Select value={newForm.sinif} onValueChange={(v) => setNewForm({ ...newForm, sinif: v as KelimeSinifi })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(SINIF_ETIKET).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Öncelik</Label>
              <Input value={newForm.oncelik} onChange={(e) => setNewForm({ ...newForm, oncelik: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Alt Grup</Label>
              <Input value={newForm.altGrup} onChange={(e) => setNewForm({ ...newForm, altGrup: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Kelime ID (opsiyonel)</Label>
              <Input value={newForm.kelimeId} onChange={(e) => setNewForm({ ...newForm, kelimeId: e.target.value })} />
            </div>
            <div className="space-y-1 md:col-span-4">
              <Label>Ajan Eşleşme Kuralı</Label>
              <Textarea rows={2} value={newForm.eslesmeKurali} onChange={(e) => setNewForm({ ...newForm, eslesmeKurali: e.target.value })} />
            </div>
            <div className="md:col-span-4 flex gap-2">
              <Button type="submit" size="sm">Kaydet</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowNew(false)}>İptal</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4 space-y-3">
          <h3 className="text-sm font-semibold">Ürün Grubu GTİP Stratejileri</h3>
          <div className="space-y-2.5 text-xs">
            {stratejiler.map((s) => (
              <div key={s.id} className="rounded border p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm">{s.urunGrubu}</strong>
                  <Badge variant="outline">{YONTEM_ETIKET[s.birincilYontem]}</Badge>
                </div>
                <div>Birincil HS: <span className="font-mono">{s.birincilHs.join(', ') || '—'}</span> · İkincil HS: <span className="font-mono">{s.ikincilHs.join(', ') || '—'}</span></div>
                {s.baglamTerimleri.length > 0 ? <div className="text-muted-foreground">Bağlam (AND): {s.baglamTerimleri.slice(0, 10).join(', ')}</div> : null}
                {s.elemeTerimleri.length > 0 ? <div className="text-destructive/90">Eleme: {s.elemeTerimleri.slice(0, 10).join(', ')}</div> : null}
                {s.notlar ? <div className="text-muted-foreground italic">{s.notlar}</div> : null}
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4 space-y-3">
          <h3 className="text-sm font-semibold">Canlı Sözlük Eşleşme Testi</h3>
          <form className="space-y-2.5" onSubmit={(e) => void handleTestMatch(e)}>
            <div className="grid gap-2 sm:grid-cols-2">
              <Select value={testGrup} onValueChange={setTestGrup}>
                <SelectTrigger><SelectValue placeholder="Ürün grubu" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Otomatik ürün grubu</SelectItem>
                  {stratejiler.map((s) => <SelectItem key={s.urunGrubu} value={s.urunGrubu}>{s.urunGrubu}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input placeholder="HS / GTİP (ör. 420212, 871410, 731520)" value={testHs} onChange={(e) => setTestHs(e.target.value)} />
            </div>
            <Textarea
              rows={2}
              placeholder="Gümrük ürün açıklaması (ör. ABS motorcycle topcase 45L veya Hard shell travel suitcase)"
              value={testAciklama}
              onChange={(e) => setTestAciklama(e.target.value)}
            />
            <Button type="submit" size="sm">Eşleşmeyi Test Et</Button>
          </form>
          {testSonuc ? (
            <div className={`rounded border p-3 text-xs space-y-1 ${testSonuc.urunEslesmesi === 'hedef' ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/5'}`}>
              <div className="flex items-center gap-1.5 font-semibold">
                {testSonuc.urunEslesmesi === 'hedef' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-amber-600" />}
                {ESLESME_ETIKET[testSonuc.urunEslesmesi]} ({testSonuc.urunGrubu ?? '—'}){testSonuc.incelemeGerekli ? ' · İnceleme gerekli' : ''}
              </div>
              <div>{testSonuc.neden}</div>
              {testSonuc.eslesenKelimeler.length > 0 ? <div>Eşleşen kelimeler: <strong>{testSonuc.eslesenKelimeler.join(', ')}</strong></div> : null}
              {testSonuc.kosulluKelimeler.length > 0 ? <div>Koşullu kelimeler: <strong>{testSonuc.kosulluKelimeler.join(', ')}</strong></div> : null}
              {testSonuc.yakinKelimeler.length > 0 ? <div>Yakın segment kelimeleri: <strong>{testSonuc.yakinKelimeler.join(', ')}</strong></div> : null}
              {testSonuc.eslesenBaglamlar.length > 0 ? <div>Eşleşen bağlam: <strong>{testSonuc.eslesenBaglamlar.join(', ')}</strong></div> : null}
              {testSonuc.elenenTerimler.length > 0 ? <div className="text-destructive">Elenen terimler: <strong>{testSonuc.elenenTerimler.join(', ')}</strong></div> : null}
            </div>
          ) : null}
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="grid gap-2 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Kelime, ID, alt grup ara…" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} />
          </div>
          <Select value={urunGrubu} onValueChange={(v) => { setUrunGrubu(v); setOffset(0); }}>
            <SelectTrigger><SelectValue placeholder="Ürün grubu" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm gruplar</SelectItem>
              {gruplar.map((g) => <SelectItem key={g.urunGrubu} value={g.urunGrubu}>{g.urunGrubu}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={dil} onValueChange={(v) => { setDil(v); setOffset(0); }}>
            <SelectTrigger><SelectValue placeholder="Dil" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm diller</SelectItem>
              {diller.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={sinif} onValueChange={(v) => { setSinif(v); setOffset(0); }}>
            <SelectTrigger><SelectValue placeholder="Sınıf" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm sınıflar</SelectItem>
              {Object.entries(SINIF_ETIKET).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Toplam {total} kayıt</span>
          <div className="flex gap-1.5">
            {(['all', 'true', 'false'] as const).map((st) => (
              <Button key={st} type="button" size="sm" variant={aktif === st ? 'default' : 'outline'} onClick={() => { setAktif(st); setOffset(0); }}>
                {st === 'all' ? 'Tümü' : st === 'true' ? 'Aktif' : 'Pasif'}
              </Button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-center text-sm text-muted-foreground">Yükleniyor…</div>
        ) : !items.length ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            Kayıtlı anahtar kelime yok. Yukarıdan <strong>PROMATS_Ihracat_Anahtar_Kelime_Bankasi.xlsx</strong> dosyasını yükleyip önizleyebilirsiniz.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Kelime ID</th>
                  <th className="px-3 py-2">Marka/Grup</th>
                  <th className="px-3 py-2">Dil</th>
                  <th className="px-3 py-2">Özgün Anahtar Kelime</th>
                  <th className="px-3 py-2">Sınıf</th>
                  <th className="px-3 py-2">Öncelik</th>
                  <th className="px-3 py-2">Alt Grup</th>
                  <th className="px-3 py-2">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2 font-mono">{item.kelimeId}</td>
                    <td className="px-3 py-2 font-medium">{item.urunGrubu}</td>
                    <td className="px-3 py-2">{item.dil}</td>
                    <td className="px-3 py-2">{item.kelime}</td>
                    <td className="px-3 py-2"><Badge variant="outline">{SINIF_ETIKET[item.sinif]}</Badge></td>
                    <td className="px-3 py-2">{item.oncelik}</td>
                    <td className="px-3 py-2 text-muted-foreground">{item.altGrup || '—'}</td>
                    <td className="px-3 py-2">
                      <Button type="button" size="sm" variant={item.aktif ? 'secondary' : 'outline'} onClick={() => void handleToggle(item)}>
                        {item.aktif ? 'Aktif' : 'Pasif'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > limit ? (
          <div className="flex items-center justify-end gap-2 text-xs">
            <Button type="button" variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - limit))}>Önceki</Button>
            <Button type="button" variant="outline" size="sm" disabled={offset + limit >= total} onClick={() => setOffset((o) => o + limit)}>Sonraki</Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
