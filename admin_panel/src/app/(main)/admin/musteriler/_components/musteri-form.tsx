'use client';

// =============================================================
// FILE: src/app/(main)/admin/musteriler/_components/musteri-form.tsx
// Paspas ERP — Müşteri oluştur / düzenle formu
// =============================================================

import { useEffect } from 'react';
import type { Resolver } from 'react-hook-form';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { useLocaleContext } from '@/i18n/LocaleProvider';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Sheet,
  SheetContent, SheetBody, SheetForm,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import {
  useCreateMusteriAdminMutation,
  useUpdateMusteriAdminMutation,
  useGetNextMusteriKodAdminQuery,
} from '@/integrations/endpoints/admin/erp/musteriler_admin.endpoints';
import type { MusteriDto } from '@/integrations/shared/erp/musteriler.types';

const schema = z.object({
  crmUlke: z.string().trim().regex(/^[A-Za-z]{2}$/).optional().or(z.literal('')),
  crmKaynak: z.string().trim().max(500).optional(),
  tur:      z.enum(['musteri', 'tedarikci']).default('musteri'),
  musteriDurumu: z.enum(['aday', 'aktif', 'pasif']).default('aktif'),
  crmTakipDurumu: z.enum(['', 'aktif', 'beklemede', 'pasif']).default(''),
  crmBeklemeNedeni: z.string().trim().max(500).optional(),
  crmYenidenTakipTarihi: z.string().date().optional().or(z.literal('')),
  kod:      z.string().trim().max(32, 'Firma kodu en fazla 32 karakter olabilir.').optional(),
  ad:       z.string().min(1, 'adRequired'),
  ilgiliKisi: z.string().optional(),
  telefon:  z.string().optional(),
  email:    z.string().email('invalidEmail').optional().or(z.literal('')),
  adres:    z.string().optional(),
  cariKodu: z.string().optional(),
  sevkiyatNotu: z.string().optional(),
  websiteUrl: z.string().url('invalidUrl').optional().or(z.literal('')),
  googleMapsUrl: z.string().url('invalidUrl').optional().or(z.literal('')),
  instagramUrl: z.string().url('invalidUrl').optional().or(z.literal('')),
  facebookUrl: z.string().url('invalidUrl').optional().or(z.literal('')),
  bayiSegment: z.enum(['toptanci', 'otomotiv', 'kucuk_bayi', 'ihracat', 'kurumsal', 'diger']).optional().or(z.literal('')),
  krediLimit: z.preprocess((v) => (v === '' || v == null ? 0 : Number(v)), z.number().min(0).default(0)),
  mevcutBakiye: z.preprocess((v) => (v === '' || v == null ? 0 : Number(v)), z.number().default(0)),
  vadeGunu: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(0).max(365).optional()),
  portalEnabled: z.boolean().default(false),
  portalStatus: z.enum(['not_invited', 'invited', 'active', 'suspended']).default('not_invited'),
  publicVeriIzni: z.boolean().default(false),
  iskonto:  z.preprocess(
    (v) => (v === '' || v == null ? 0 : Number(v)),
    z.number().min(0).max(100).default(0),
  ),
  isActive: z.boolean().default(true),
});

type FormValues = z.infer<typeof schema>;

const emptyDefaults: FormValues = {
  tur: 'musteri',
  musteriDurumu: 'aktif',
  crmTakipDurumu: 'aktif',
  crmBeklemeNedeni: '',
  crmYenidenTakipTarihi: '',
  kod: '',
  ad: '',
  ilgiliKisi: '',
  telefon: '',
  email: '',
  adres: '',
  cariKodu: '',
  sevkiyatNotu: '',
  websiteUrl: '',
  googleMapsUrl: '',
  instagramUrl: '',
  facebookUrl: '',
  bayiSegment: '',
  krediLimit: 0,
  mevcutBakiye: 0,
  vadeGunu: undefined,
  portalEnabled: false,
  portalStatus: 'not_invited',
  publicVeriIzni: false,
  iskonto: 0,
  isActive: true,
};

interface MusteriFormProps {
  open: boolean;
  onClose: () => void;
  musteri?: MusteriDto | null;
  crmMode?: boolean;
  onOpenCompany?: (id: string) => void;
}

export default function MusteriForm({ open, onClose, musteri, crmMode = false, onOpenCompany }: MusteriFormProps) {
  const { t } = useLocaleContext();
  const tValidation = (key: string) => t(`admin.erp.musteriler.validation.${key}`);
  const isEdit = !!musteri;
  const [create, createState] = useCreateMusteriAdminMutation();
  const [update, updateState] = useUpdateMusteriAdminMutation();
  const busy = createState.isLoading || updateState.isLoading;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: emptyDefaults,
  });

  const watchTur = form.watch('tur');
  const isProspect = watchTur === 'musteri' && form.watch('musteriDurumu') === 'aday';
  const crmProspect = crmMode && isProspect;
  const crmTakipDurumu = form.watch('crmTakipDurumu');
  const legacyCustomerStatus = musteri?.musteriDurumu === 'pasif' ? 'pasif' : 'aktif';
  const { data: nextKodData } = useGetNextMusteriKodAdminQuery(
    { tur: watchTur },
    { skip: isEdit },
  );

  useEffect(() => {
    if (musteri) {
      form.reset({
        tur:      musteri.tur,
        musteriDurumu: musteri.musteriDurumu,
        crmTakipDurumu: musteri.crmTakip?.durum ?? '',
        crmBeklemeNedeni: musteri.crmTakip?.beklemeNedeni ?? '',
        crmYenidenTakipTarihi: musteri.crmTakip?.yenidenTakipTarihi ?? '',
        kod:      musteri.kod,
        ad:       musteri.ad,
        ilgiliKisi: musteri.ilgiliKisi ?? '',
        telefon:  musteri.telefon ?? '',
        email:    musteri.email ?? '',
        adres:    musteri.adres ?? '',
        cariKodu: musteri.cariKodu ?? '',
        sevkiyatNotu: musteri.sevkiyatNotu ?? '',
        websiteUrl: musteri.websiteUrl ?? '',
        googleMapsUrl: musteri.googleMapsUrl ?? '',
        instagramUrl: musteri.instagramUrl ?? '',
        facebookUrl: musteri.facebookUrl ?? '',
        bayiSegment: musteri.bayiSegment ?? '',
        krediLimit: musteri.krediLimit,
        mevcutBakiye: musteri.mevcutBakiye,
        vadeGunu: musteri.vadeGunu ?? undefined,
        portalEnabled: musteri.portalEnabled,
        portalStatus: musteri.portalStatus,
        publicVeriIzni: musteri.publicVeriIzni,
        iskonto:  musteri.iskonto,
        isActive: musteri.isActive,
      });
    } else {
      form.reset(emptyDefaults);
    }
  }, [musteri, open]);

  async function onSubmit(values: FormValues) {
    const { crmTakipDurumu, crmBeklemeNedeni, crmYenidenTakipTarihi, crmUlke, crmKaynak, ...company } = values;
    const candidateProfile = crmMode && values.tur === 'musteri' && values.musteriDurumu === 'aday';
    const crmTakipChanged = !isEdit || form.getFieldState('crmTakipDurumu').isDirty ||
      form.getFieldState('crmBeklemeNedeni').isDirty || form.getFieldState('crmYenidenTakipTarihi').isDirty;
    const payload = {
      ...company,
      crmUlke: crmMode && !isEdit ? crmUlke?.toUpperCase() || undefined : undefined,
      crmKaynak: crmMode && !isEdit ? crmKaynak || undefined : undefined,
      crmTakip: crmMode && crmTakipChanged && crmTakipDurumu ? {
        durum: crmTakipDurumu,
        beklemeNedeni: crmTakipDurumu === 'beklemede' ? crmBeklemeNedeni || null : null,
        yenidenTakipTarihi: crmTakipDurumu === 'beklemede' ? crmYenidenTakipTarihi || null : null,
      } : undefined,
      kod: values.kod?.trim() || undefined,
      ilgiliKisi: candidateProfile ? undefined : values.ilgiliKisi?.trim() || undefined,
      telefon: values.telefon?.trim() || undefined,
      email: values.email?.trim() || undefined,
      adres: values.adres?.trim() || undefined,
      cariKodu: candidateProfile ? undefined : values.cariKodu?.trim() || undefined,
      sevkiyatNotu: candidateProfile ? undefined : values.sevkiyatNotu?.trim() || undefined,
      websiteUrl: values.websiteUrl?.trim() || undefined,
      googleMapsUrl: values.googleMapsUrl?.trim() || undefined,
      instagramUrl: values.instagramUrl?.trim() || undefined,
      facebookUrl: values.facebookUrl?.trim() || undefined,
      bayiSegment: values.musteriDurumu === 'aday' ? undefined : values.bayiSegment || undefined,
      iskonto: values.musteriDurumu === 'aday' ? undefined : values.iskonto,
      krediLimit: candidateProfile ? undefined : values.krediLimit,
      mevcutBakiye: candidateProfile ? undefined : values.mevcutBakiye,
      vadeGunu: candidateProfile ? undefined : values.vadeGunu ?? undefined,
      portalEnabled: candidateProfile ? undefined : values.portalEnabled,
      portalStatus: candidateProfile ? undefined : values.portalStatus,
    };
    try {
      if (isEdit && musteri) {
        const changes = crmMode
          ? Object.fromEntries(Object.entries(payload).filter(([key, value]) =>
              value !== undefined && (key === 'crmTakip' || form.getFieldState(key as keyof FormValues).isDirty),
            ))
          : payload;
        if (crmMode && !Object.keys(changes).length) {
          onClose();
          return;
        }
        await update({ id: musteri.id, body: changes }).unwrap();
        toast.success(t('admin.erp.common.updated', { item: t('admin.erp.musteriler.singular') }));
      } else {
        await create(payload).unwrap();
        toast.success(t('admin.erp.common.created', { item: t('admin.erp.musteriler.singular') }));
      }
      onClose();
    } catch (err: any) {
      const error = err?.data?.error;
      if (error?.field === 'kod') form.setError('kod', { message: error.message }, { shouldFocus: true });
      toast.error(error?.message ?? t('admin.erp.common.operationFailed'));
    }
  }

  function suggestWebsite() {
    const email = form.getValues('email')?.trim();
    const domain = email?.includes('@') ? email.split('@').at(-1) : '';
    if (domain && !['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com'].includes(domain.toLowerCase())) {
      form.setValue('websiteUrl', `https://www.${domain.toLowerCase()}`, { shouldDirty: true, shouldValidate: true });
      return;
    }

    const slug = form.getValues('ad')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i')
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 48);
    if (slug) {
      form.setValue('websiteUrl', `https://www.${slug}.com.tr`, { shouldDirty: true, shouldValidate: true });
    }
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent scroll="body">
        <SheetHeader>
          <SheetTitle>{crmMode ? (isEdit ? 'Firmayı düzenle' : 'Yeni firma') : t(isEdit ? 'admin.erp.musteriler.editItem' : 'admin.erp.musteriler.newItem')}</SheetTitle>
        </SheetHeader>

        <SheetForm onSubmit={form.handleSubmit(onSubmit)}>
          <SheetBody className="space-y-4">
            {crmMode ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {!isEdit && <>
                  <div className="space-y-2"><Label htmlFor="crm-ulke">Ülke kodu</Label>
                    <Input id="crm-ulke" placeholder="RO" maxLength={2} {...form.register('crmUlke')} />
                    {form.formState.errors.crmUlke && <p role="alert" className="text-sm text-destructive">İki harfli ülke kodu girin.</p>}
                  </div>
                  <div className="space-y-2"><Label htmlFor="crm-kaynak">Kaynak</Label>
                    <Input id="crm-kaynak" maxLength={500} {...form.register('crmKaynak')} />
                  </div>
                </>}
                <div className="space-y-2">
                  <Label htmlFor="crm-firma-turu">Firma türü</Label>
                  <Select value={isProspect ? 'aday' : 'musteri'} onValueChange={(v) => form.setValue('musteriDurumu', v === 'aday' ? 'aday' : legacyCustomerStatus, { shouldDirty: true })}>
                    <SelectTrigger id="crm-firma-turu"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="aday">Aday</SelectItem>
                      <SelectItem value="musteri">Müşteri</SelectItem>
                    </SelectContent>
                  </Select>
                  {!isProspect && legacyCustomerStatus === 'pasif' && <p className="text-xs text-muted-foreground">Satış durumu pasif.</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="crm-takip-durumu">Takip durumu</Label>
                  <Select value={crmTakipDurumu} onValueChange={(v) => form.setValue('crmTakipDurumu', v as FormValues['crmTakipDurumu'], { shouldDirty: true })}>
                    <SelectTrigger id="crm-takip-durumu"><SelectValue placeholder="Seçilmedi" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="aktif">Aktif</SelectItem>
                      <SelectItem value="beklemede">Beklemede</SelectItem>
                      <SelectItem value="pasif">Pasif</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {crmTakipDurumu === 'beklemede' && <>
                  <div className="space-y-2">
                    <Label htmlFor="crm-bekleme-nedeni">Bekleme nedeni</Label>
                    <Input id="crm-bekleme-nedeni" maxLength={500} {...form.register('crmBeklemeNedeni')} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="crm-yeniden-takip-tarihi">Yeniden takip tarihi</Label>
                    <Input id="crm-yeniden-takip-tarihi" type="date" {...form.register('crmYenidenTakipTarihi')} />
                  </div>
                </>}
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Firma durumu</Label>
                <Select value={form.watch('musteriDurumu')} onValueChange={(v) => form.setValue('musteriDurumu', v as FormValues['musteriDurumu'], { shouldDirty: true })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aday">Aday</SelectItem>
                    <SelectItem value="aktif">Müşteri</SelectItem>
                    <SelectItem value="pasif">Pasif müşteri</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {/* Kod + Ad */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('admin.erp.musteriler.form.kod')}</Label>
                <Input 
                  {...form.register('kod')} 
                  placeholder={nextKodData?.kod || t('admin.erp.musteriler.form.kodPlaceholder')} 
                />
                {!isEdit && <p className="text-xs text-muted-foreground">Boş bırakırsanız firma kodu kaydederken oluşturulur.</p>}
                {form.formState.errors.kod?.message && <p className="text-xs text-destructive">{form.formState.errors.kod.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>{t('admin.erp.musteriler.form.ad')} *</Label>
                <Input {...form.register('ad')} placeholder={t('admin.erp.musteriler.form.adPlaceholder')} />
                {form.formState.errors.ad && (
                  <p className="text-xs text-destructive">{tValidation(form.formState.errors.ad.message ?? 'adRequired')}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {!crmProspect && <div className="space-y-2">
                <Label htmlFor="musteri-ilgili-kisi">{t('admin.erp.musteriler.form.ilgiliKisi')}</Label>
                <Input id="musteri-ilgili-kisi" {...form.register('ilgiliKisi')} placeholder={t('admin.erp.musteriler.form.ilgiliKisiPlaceholder')} />
              </div>}
              <div className="space-y-2">
                <Label htmlFor="musteri-email">{crmProspect ? 'Şirket e-postası' : t('admin.erp.musteriler.form.email')}</Label>
                <Input id="musteri-email" {...form.register('email')} placeholder={t('admin.erp.musteriler.form.emailPlaceholder')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="musteri-telefon">{crmProspect ? 'Şirket telefonu' : t('admin.erp.musteriler.form.telefon')}</Label>
                <Input id="musteri-telefon" {...form.register('telefon')} placeholder={t('admin.erp.musteriler.form.telefonPlaceholder')} />
              </div>
              <div className="space-y-2">
                <Label>{t('admin.erp.musteriler.form.websiteUrl')}</Label>
                <div className="flex gap-2">
                <Input {...form.register('websiteUrl')} placeholder={t('admin.erp.musteriler.form.websiteUrlPlaceholder')} />
                  {!crmMode && <Button type="button" variant="outline" onClick={suggestWebsite}>
                    {t('admin.erp.musteriler.form.suggestWebsite')}
                  </Button>}
                </div>
                {form.formState.errors.websiteUrl && (
                  <p className="text-xs text-destructive">{tValidation(form.formState.errors.websiteUrl.message ?? 'invalidUrl')}</p>
                )}
              </div>
            </div>

            {/* Adres */}
            <div className="space-y-2">
              <Label>{t('admin.erp.musteriler.form.adres')}</Label>
              <Input {...form.register('adres')} placeholder={t('admin.erp.musteriler.form.adresPlaceholder')} />
            </div>

            {crmProspect && (
              <div>
                {musteri && onOpenCompany ? (
                  <Button type="button" variant="outline" size="sm" disabled={busy || form.formState.isDirty} onClick={() => {
                    onClose();
                    onOpenCompany(musteri.id);
                  }}>
                    Firma profilinde yetkilileri aç
                  </Button>
                ) : <p className="text-sm text-muted-foreground">Firma kaydedildikten sonra yetkilileri firma profilinden ekleyebilirsiniz.</p>}
              </div>
            )}
            {!crmProspect && <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('admin.erp.musteriler.form.sevkiyatNotu')}</Label>
                <Textarea
                  {...form.register('sevkiyatNotu')}
                  rows={3}
                  placeholder={t('admin.erp.musteriler.form.sevkiyatNotuPlaceholder')}
                />
              </div>
            </div>}
            {!crmProspect && <div className="rounded-md border p-3">
              <h3 className="text-sm font-medium">{t('admin.erp.musteriler.form.dealerProfile')}</h3>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {!isProspect && <div className="space-y-2">
                  <Label>{t('admin.erp.musteriler.form.bayiSegment')}</Label>
                  <Select
                    value={form.watch('bayiSegment') || 'none'}
                    onValueChange={(v) => form.setValue('bayiSegment', v === 'none' ? '' : v as FormValues['bayiSegment'], { shouldDirty: true })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t('admin.erp.common.notSelected')}</SelectItem>
                      <SelectItem value="toptanci">{t('admin.erp.musteriler.segments.toptanci')}</SelectItem>
                      <SelectItem value="otomotiv">{t('admin.erp.musteriler.segments.otomotiv')}</SelectItem>
                      <SelectItem value="kucuk_bayi">{t('admin.erp.musteriler.segments.kucuk_bayi')}</SelectItem>
                      <SelectItem value="ihracat">{t('admin.erp.musteriler.segments.ihracat')}</SelectItem>
                      <SelectItem value="kurumsal">{t('admin.erp.musteriler.segments.kurumsal')}</SelectItem>
                      <SelectItem value="diger">{t('admin.erp.musteriler.segments.diger')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>}
                <div className="space-y-2">
                  <Label>{t('admin.erp.musteriler.form.portalStatus')}</Label>
                  <Select
                    value={form.watch('portalStatus')}
                    onValueChange={(v) => form.setValue('portalStatus', v as FormValues['portalStatus'], { shouldDirty: true })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="not_invited">{t('admin.erp.musteriler.portalStatuses.not_invited')}</SelectItem>
                      <SelectItem value="invited">{t('admin.erp.musteriler.portalStatuses.invited')}</SelectItem>
                      <SelectItem value="active">{t('admin.erp.musteriler.portalStatuses.active')}</SelectItem>
                      <SelectItem value="suspended">{t('admin.erp.musteriler.portalStatuses.suspended')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>{t('admin.erp.musteriler.form.krediLimit')}</Label>
                  <Input type="number" min={0} step="0.01" {...form.register('krediLimit')} />
                </div>
                <div className="space-y-2">
                  <Label>{t('admin.erp.musteriler.form.mevcutBakiye')}</Label>
                  <Input type="number" step="0.01" {...form.register('mevcutBakiye')} />
                </div>
                <div className="space-y-2">
                  <Label>{t('admin.erp.musteriler.form.vadeGunu')}</Label>
                  <Input type="number" min={0} max={365} {...form.register('vadeGunu')} placeholder="30" />
                </div>
                <div className="flex items-center gap-3 pt-6">
                  <Switch checked={form.watch('portalEnabled')} onCheckedChange={(v) => form.setValue('portalEnabled', v, { shouldDirty: true })} />
                  <Label>{t('admin.erp.musteriler.form.portalEnabled')}</Label>
                </div>
              </div>
            </div>}

            <div className="rounded-md border p-3">
              <h3 className="text-sm font-medium">{t('admin.erp.musteriler.form.publicSignals')}</h3>
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>{t('admin.erp.musteriler.form.googleMapsUrl')}</Label>
                    <Input {...form.register('googleMapsUrl')} placeholder="https://maps.google.com/..." />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('admin.erp.musteriler.form.instagramUrl')}</Label>
                    <Input {...form.register('instagramUrl')} placeholder="https://instagram.com/..." />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>{t('admin.erp.musteriler.form.facebookUrl')}</Label>
                  <Input {...form.register('facebookUrl')} placeholder="https://facebook.com/..." />
                </div>
                <div className="flex items-center gap-3">
                  <Switch checked={form.watch('publicVeriIzni')} onCheckedChange={(v) => form.setValue('publicVeriIzni', v, { shouldDirty: true })} />
                  <Label>{t('admin.erp.musteriler.form.publicVeriIzni')}</Label>
                </div>
              </div>
            </div>

            {/* İskonto */}
            {!isProspect && <div className="space-y-2">
              <Label>{t('admin.erp.musteriler.form.iskonto')}</Label>
              <Input
                type="number"
                min={0}
                max={100}
                step="0.01"
                {...form.register('iskonto')}
                placeholder={t('admin.erp.musteriler.form.iskontoPlaceholder')}
              />
            </div>}

            {/* Aktif */}
            <div className="flex items-center gap-3">
              <Switch
                id="musteri-kayit-etkin"
                checked={form.watch('isActive')}
                onCheckedChange={(v) => form.setValue('isActive', v, { shouldDirty: true })}
              />
              <Label htmlFor="musteri-kayit-etkin">{crmMode ? 'ERP kaydı etkin' : t('admin.erp.musteriler.form.aktif')}</Label>
            </div>
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="flex-1">
              {t('admin.common.cancel')}
            </Button>
            <Button type="submit" disabled={busy} className="flex-1">
              {busy ? t('admin.erp.common.saving') : t('admin.common.save')}
            </Button>
          </SheetFooter>
        </SheetForm>
      </SheetContent>
    </Sheet>
  );
}
