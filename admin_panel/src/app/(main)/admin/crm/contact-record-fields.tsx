'use client';

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { contactChannels } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import type { ContactChannel } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

const selectClass = 'mt-1 block min-h-10 w-full rounded-md border bg-background px-2';

export function ContactRecordFields({ contacts, initial, attempted, resultRequired = false }: {
  contacts: { id: string; name: string }[];
  initial?: { subject?: string; channel?: ContactChannel | null; contactId?: string | null; topic?: string | null };
  attempted?: boolean;
  resultRequired?: boolean;
}) {
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm">Yetkili
        <select name="contactId" defaultValue={initial?.contactId ?? ''} className={selectClass}>
          <option value="">Belirtilmedi</option>
          {contacts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </label>
      <label className="block text-sm">Kanal
        <select name="channel" defaultValue={initial?.channel ?? ''} className={selectClass} required>
          <option value="">Kanal seçin</option>
          {Object.entries(contactChannels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="block text-sm">İletişim başlığı<Input name="subject" defaultValue={initial?.subject} maxLength={255} required /></label>
      <label className="block text-sm">Konu<Input name="topic" defaultValue={initial?.topic ?? ''} maxLength={255} /></label>
    </div>
    <label className="block text-sm">
      {attempted ? 'Deneme tarihi ve saati' : 'Gerçekleşen tarih ve saat'} (Türkiye saati)
      <Input name="occurredAt" type="datetime-local" required />
    </label>
    <label className="block text-sm">Kısa sonuç
      <Textarea name="result" rows={2} maxLength={500} required={resultRequired} />
    </label>
    <label className="block text-sm">Ayrıntı (isteğe bağlı)<Textarea name="body" rows={3} maxLength={5000} /></label>
  </div>;
}
