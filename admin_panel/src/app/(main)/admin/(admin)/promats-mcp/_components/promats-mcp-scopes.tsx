'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useUpdatePromatsMcpScopesMutation, type PromatsMcpJeton, type PromatsMcpListe, type PromatsScope } from '@/integrations/endpoints/admin/promats_mcp.endpoints';

type ScopeOptions = PromatsMcpListe['kapsamSecenekleri'];
const prerequisites: Partial<Record<PromatsScope, PromatsScope>> = {
  crm_arastirma: 'crm_okuma',
  crm_aktarim: 'crm_okuma',
  crm_gumruk_oku: 'crm_okuma',
  ofis_yaz: 'ofis_oku',
  tema_yaz: 'tema_oku',
  teklif_kurali_yaz: 'teklif_kurali_oku',
};

export function McpScopeChecklist({ options, scopes, onChange, disabled }: {
  options: ScopeOptions; scopes: PromatsScope[]; onChange: (scopes: PromatsScope[]) => void; disabled?: boolean;
}) {
  return <fieldset className="space-y-2" disabled={disabled}>
    <legend className="mb-1 text-sm font-medium">Kapsamlar</legend>
    {options.map(({ kod, ad, aciklama }) => <label key={kod} className="flex items-start gap-2 rounded-lg border p-3 text-sm">
      <input type="checkbox" className="mt-1 accent-primary" checked={scopes.includes(kod)} onChange={(event) => {
        const required = prerequisites[kod];
        const scopesNext = event.target.checked
          ? [...new Set([...scopes, kod, ...(required ? [required] : [])])]
          : scopes.filter((scope) => scope !== kod && prerequisites[scope] !== kod);
        onChange(scopesNext);
      }} />
      <span><strong>{ad}</strong><span className="block text-xs text-muted-foreground">{aciklama}</span></span>
    </label>)}
  </fieldset>;
}

export function EditMcpScopes({ item, options, onClose, onSaved }: {
  item: PromatsMcpJeton; options: ScopeOptions; onClose: () => void; onSaved: () => void;
}) {
  const [scopes, setScopes] = useState(item.kapsamlar);
  const [update, { isLoading }] = useUpdatePromatsMcpScopesMutation();
  const changed = scopes.length !== item.kapsamlar.length || scopes.some((scope) => !item.kapsamlar.includes(scope));
  async function save() {
    if (isLoading || !changed || !scopes.length) return;
    try {
      await update({ id: item.id, kapsamlar: scopes, oncekiKapsamlar: item.kapsamlar }).unwrap();
      toast.success('Kapsamlar kaydedildi. Asistanınızın araç listesini yenileyin.');
      onSaved();
    } catch (error) {
      const status = (error as { status?: number }).status;
      toast.error(status === 409
        ? 'Bağlantı değişmiş veya kapanmış. Listeyi yenileyip bağlantıyı tekrar açın.'
        : 'Kapsamlar kaydedilemedi.');
    }
  }
  return <Sheet open onOpenChange={(open) => { if (!open && !isLoading) onClose(); }}>
    <SheetContent>
      <SheetHeader>
        <SheetTitle>Kapsamları düzenle</SheetTitle>
        <SheetDescription>{item.ad} · {item.kullanici.ad}</SheetDescription>
      </SheetHeader>
      <SheetBody asChild>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <p className="text-sm text-muted-foreground">Seçtiğiniz kapsamlar bu bağlantıya uygulanır. Onaylı işlemler için sohbetten işlem onayı gerekir.</p>
          <McpScopeChecklist options={options} scopes={scopes} onChange={setScopes} disabled={isLoading} />
          <Button type="submit" disabled={!changed || !scopes.length || isLoading}>{isLoading ? 'Kaydediliyor…' : 'Kapsamları kaydet'}</Button>
        </form>
      </SheetBody>
    </SheetContent>
  </Sheet>;
}
