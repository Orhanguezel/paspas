'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStructuredCompanyProfileQuery, useUpdateStructuredCompanyProfileMutation, type CompanyFields } from '@/integrations/endpoints/admin/erp/crm_company_data.endpoints';
import type { CompanyContact } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';

const fieldClass = 'mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm';
const yesNo = { unknown: 'Belirtilmemiş', yes: 'Evet', no: 'Hayır' };
const interests = { unknown: 'Belirtilmemiş', possible: 'Olası', confirmed: 'Doğrulandı', not_interested: 'İlgilenmiyor' };
const split = (value: string) => value.split(',').map(part => part.trim()).filter(Boolean);

export default function CompanyStructuredProfile({ id, contacts, onSaved }: { id: string; contacts: CompanyContact[]; onSaved: () => void }) {
  const profile = useStructuredCompanyProfileQuery(id);
  const [update, request] = useUpdateStructuredCompanyProfileMutation();
  const [message, setMessage] = useState('');
  const current = profile.currentData;
  const fields = current?.fields ?? {};

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    const updated: CompanyFields = {
      ...(value('country') ? { country: value('country') } : {}),
      source: value('source') || null, profile: value('profile') || null, scale: value('scale') || null,
      priority: value('priority') ? Number(value('priority')) : null,
      salesChannels: split(value('salesChannels')), worldImport: value('worldImport') as CompanyFields['worldImport'],
      turkeyImport: value('turkeyImport') as CompanyFields['turkeyImport'],
      promatsInterest: value('promatsInterest') as CompanyFields['promatsInterest'],
      ...(value('primaryContactId') || fields.primaryContactId !== undefined ? { primaryContactId: value('primaryContactId') || null } : {}),
      whatsapp: value('whatsapp') || null,
      ...(value('leadDeskRef') ? { leadDeskRef: value('leadDeskRef') } : {}),
      ...(value('activity') ? { productRange: {
        activity: value('activity'), groups: split(value('groups')),
        ...(value('coverage') ? { coverage: value('coverage') } : {}),
        sale: value('sale') as NonNullable<CompanyFields['productRange']>['sale'],
      } } : {}),
    };
    const changes = Object.fromEntries(Object.entries(updated).filter(([key, next]) =>
      JSON.stringify(next) !== JSON.stringify(fields[key as keyof CompanyFields] ?? (next === null ? null : undefined))));
    if (!Object.keys(changes).length) { setMessage('Değişiklik bulunmuyor.'); return; }
    try {
      await update({ id, revision: current.revision, fields: changes }).unwrap();
      onSaved();
      setMessage(`${current.code} güncellendi.`);
    } catch (error) {
      setMessage((error as { data?: { error?: { message?: string } } })?.data?.error?.message ?? 'Firma alanları kaydedilemedi.');
    }
  }

  const dropdown = (name: string, label: string, options: Record<string, string>, selected?: string) =>
    <label className="text-sm">{label}<select name={name} defaultValue={selected ?? 'unknown'} className={fieldClass}>
      {Object.entries(options).map(([key, option]) => <option key={key} value={key}>{option}</option>)}
    </select></label>;
  return <details className="rounded-lg border bg-card p-4">
    <summary className="cursor-pointer font-medium">Ticari firma alanları {current?.code}</summary>
    {!current && <p className="mt-2 text-sm">{profile.isError ? 'Firma alanları okunamadı.' : 'Firma alanları yükleniyor…'}</p>}
    {current && <form key={current.revision} onSubmit={submit} className="mt-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">Ülke<Input name="country" defaultValue={fields.country ?? ''} maxLength={120} /></label>
        <label className="text-sm">Kaynak<Input name="source" defaultValue={fields.source ?? ''} maxLength={500} /></label>
        <label className="text-sm">Profil<Input name="profile" defaultValue={fields.profile ?? ''} maxLength={100} /></label>
        <label className="text-sm">Ölçek<Input name="scale" defaultValue={fields.scale ?? ''} maxLength={500} /></label>
        <label className="text-sm">Ürün gamı<Input name="activity" defaultValue={fields.productRange?.activity ?? ''} maxLength={500} /></label>
        <label className="text-sm">Paspas kapsamı<Input name="coverage" defaultValue={fields.productRange?.coverage ?? ''} maxLength={500} /></label>
        <label className="text-sm">Ürün grupları<Input name="groups" defaultValue={fields.productRange?.groups.join(', ') ?? ''} /></label>
        <label className="text-sm">Satış kanalları<Input name="salesChannels" defaultValue={fields.salesChannels?.join(', ') ?? ''} /></label>
        {dropdown('sale', 'Paspas satışı', yesNo, fields.productRange?.sale)}
        {dropdown('worldImport', 'Dünyadan ithalat', yesNo, fields.worldImport)}
        {dropdown('turkeyImport', 'Türkiye’den ithalat', yesNo, fields.turkeyImport)}
        {dropdown('promatsInterest', 'PROMATS alım ilgisi', interests, fields.promatsInterest)}
        <label className="text-sm">Öncelik puanı<Input type="number" min={0} max={100} name="priority" defaultValue={fields.priority ?? ''} /></label>
        <label className="text-sm">Şirket WhatsApp<Input name="whatsapp" type="tel" defaultValue={fields.whatsapp ?? ''} /></label>
        <label className="text-sm">Araştırma Masası kaydı<Input name="leadDeskRef" placeholder="PRM-C00000" defaultValue={fields.leadDeskRef?.startsWith('PRM-C') ? fields.leadDeskRef : ''} /></label>
        <label className="text-sm">Ana yetkili<select className={fieldClass} name="primaryContactId" defaultValue={fields.primaryContactId ?? ''}>
          <option value="">Seçilmedi</option>{contacts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></label>
      </div>
      <Button type="submit" disabled={request.isLoading}>Firma alanlarını kaydet</Button>
      {message && <p role={request.isError ? 'alert' : 'status'} className="text-sm">{message}</p>}
    </form>}
  </details>;
}
