'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { baseApi } from '@/integrations/baseApi';
import { useCrmGmailStatusQuery } from './takip/gmail-connection';
import { CorporateMailConnection, useCorporateMailboxQuery } from './takip/corporate-mail-connection';
import { useCrmAddActivityMutation } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import { formatCrmDate, taskDatePayload } from './takip/task-outcome';

type Scope = { customerId: string; taskId?: string };
type Attachment = { name: string; data: string };
type Content = { to: string; cc: string[]; subject: string; text: string; nextAction: string; attachments: Attachment[] };
type Version = { id: string; revision: number };
type Provider = 'gmail' | 'smtp';
type Draft = Version & { provider?: Provider; sender?: string | null; state: 'draft' | 'sending' | 'unconfirmed' | 'sent'; content: Content };
type Preview = {
  draft: Draft | null; followup?: { state: string; due_at: string; research_job_id: string | null } | null; recipient: string; taskSubject: string | null;
  contacts: { name: string; email: string }[];
  pending: { sender: string; subject: string; received_at: string }[];
};

const followupLabels: Record<string, string> = {
  pending: 'Yanıt bekleniyor',
  unavailable: 'Yanıt kontrol edilemedi',
  review: 'Yazışma inceleme bekliyor',
  answered: 'Yanıt geldi. Planı değerlendirin.',
  queued: 'Araştırma sıraya alındı',
  cancelled: 'Koşullu takip durduruldu',
};

const root = (scope: Scope) => '/admin/crm/eposta/firmalar/' + scope.customerId;
const params = (scope: Scope) => scope.taskId ? { taskId: scope.taskId } : undefined;
type Suggestion = { subject: string; text: string; nextAction: string | null; missing: string[] };

const mail = baseApi.enhanceEndpoints({ addTagTypes: ['CrmTasks', 'CrmCompanyDesk'] }).injectEndpoints({
  endpoints: build => ({
    crmMailPreview: build.query<Preview, Scope>({
      query: scope => ({ url: root(scope) + '/taslak', params: params(scope) }),
    }),
    crmMailSave: build.mutation<Draft, Scope & { previous: Version | null; content: Content }>({
      query: ({ previous, content, ...scope }) => ({
        url: root(scope) + '/taslak', params: params(scope), method: 'PUT', body: { previous, content },
      }),
    }),
    crmMailSuggest: build.mutation<Suggestion, Scope>({
      query: scope => ({ url: root(scope) + '/oneri', params: params(scope), method: 'POST' }),
    }),
    crmMailSend: build.mutation<{ state: 'sent'; rejectedCc?: string[] }, Scope & Version & { provider: Provider }>({
      query: ({ id, revision, provider, ...scope }) => ({
        url: root(scope) + '/gonder', params: params(scope), method: 'POST', body: { id, revision, provider },
      }),
      invalidatesTags: ['FirsatAktiviteler'],
    }),
    crmMailFollowup: build.mutation<{ id: string }, Scope & { draftId: string; subject: string; dueAt: string; focus: string }>({
      query: ({ customerId, taskId, ...body }) => ({
        url: root({ customerId }) + '/kosullu-takip', params: params({ customerId, taskId }), method: 'POST', body,
      }),
      invalidatesTags: ['FirsatAktiviteler','CrmTasks','CrmCompanyDesk'],
    }),
    crmMailSync: build.mutation<{ checked: number; replies: number; review: number }, Scope & { provider: Provider }>({
      query: ({ provider, ...scope }) => ({ url: root(scope) + '/yanitlari-kontrol-et', params: params(scope), method: 'POST', body: { provider } }),
      invalidatesTags: ['FirsatAktiviteler'],
    }),
  }),
});

function errorMessage(error: unknown, fallback: string) {
  const message = (error as { data?: { error?: { message?: unknown } } })?.data?.error?.message;
  return typeof message === 'string' ? message : fallback;
}

function readFile(file: File) {
  return new Promise<Attachment>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve({ name: file.name, data: String(reader.result).split(',')[1] ?? '' }));
    reader.addEventListener('error', () => reject(new Error('Dosya okunamadı.')));
    reader.readAsDataURL(file);
  });
}

function MailForm({ scope, preview, accounts, onClose }: {
  scope: Scope; preview: Preview; accounts: Record<Provider, string | null>; onClose: () => void;
}) {
  const [draft, setDraft] = useState(preview.draft);
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);
  const [recipient, setRecipient] = useState(preview.draft?.content.to ?? preview.recipient);
  const [cc, setCc] = useState(preview.draft?.content.cc.join(', ') ?? '');
  const [subject, setSubject] = useState(preview.draft?.content.subject ?? '');
  const [body, setBody] = useState(preview.draft?.content.text ?? '');
  const [attachments, setAttachments] = useState(preview.draft?.content.attachments ?? []);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [save] = mail.useCrmMailSaveMutation();
  const [send] = mail.useCrmMailSendMutation();
  const [suggest, suggesting] = mail.useCrmMailSuggestMutation();
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [nextAction, setNextAction] = useState(preview.draft?.content.nextAction ?? '');
  const [includeNextAction, setIncludeNextAction] = useState(false);
  const [showNextAction, setShowNextAction] = useState(Boolean(preview.draft?.content.nextAction));
  const [nextDate, setNextDate] = useState('');
  const [nextTime, setNextTime] = useState('');
  const [taskSaved, setTaskSaved] = useState(false);
  const [condition, setCondition] = useState(false);
  const [focus, setFocus] = useState('');
  const [schedule, scheduled] = mail.useCrmMailFollowupMutation();
  const [createTask, taskCreate] = useCrmAddActivityMutation();
  const choices = useId();
  const editable = !draft || draft.state === 'draft';
  const provider = editable ? selectedProvider ?? (accounts.gmail ? 'gmail' : 'smtp') : draft?.provider ?? 'gmail';
  const email = editable ? accounts[provider] : draft?.sender ?? accounts[provider];
  const content = { to: recipient.trim(), cc: cc.split(/[,;\s]+/).filter(Boolean), subject: subject.trim(), text: body, nextAction, attachments };

  async function persist() {
    const saved = await save({ ...scope, previous: draft && { id: draft.id, revision: draft.revision }, content }).unwrap();
    setDraft(saved);
    return saved;
  }

  async function action(intent: 'save' | 'send' | 'check') {
    setBusy(true);
    setProblem(false);
    setMessage('');
    setConfirm(false);
    try {
      const current = intent === 'check' ? draft : await persist();
      if (intent === 'save') {
        setMessage('Taslak kaydedildi.');
      } else if (current) {
        const sent = await send({ ...scope, id: current.id, revision: current.revision, provider }).unwrap();
        setDraft({ ...current, state: 'sent', provider, sender: email });
        setMessage(sent.rejectedCc?.length
          ? 'İleti firma geçmişine eklendi. Posta sunucusu şu Bilgi adreslerini reddetti: ' + sent.rejectedCc.join(', ')
          : 'Posta sunucusu gönderimi kabul etti. İleti firma geçmişine eklendi.');
      }
    } catch (error) {
      setProblem(true);
      const notice = errorMessage(error, 'İşlem tamamlanamadı. Güncel taslağı yeniden açın.');
      setMessage(notice);
      if (intent === 'send' && notice.includes('henüz doğrulanamadı')) {
        setDraft(current => current ? { ...current, state: 'unconfirmed', provider, sender: email } : current);
      }
    } finally {
      setBusy(false);
    }
  }

  async function requestSuggestion() {
    try {
      setProblem(false);
      setMessage('');
      const proposed = await suggest(scope).unwrap();
      setIncludeNextAction(Boolean(proposed.nextAction && !nextAction.trim()));
      setSuggestion(proposed);
    } catch (error) {
      setProblem(true);
      setMessage(errorMessage(error, 'Yapay zekâ önerisi şu anda alınamadı.'));
    }
  }

  async function saveNextAction() {
    if (!draft || !nextDate || !nextAction.trim()) return;
    try {
      if (condition) {
        await schedule({ ...scope, draftId:draft.id, subject:nextAction.trim(),
          dueAt: taskDatePayload(nextDate,nextTime || '17:00'), focus:focus.trim() }).unwrap();
      } else {
        await createTask({
          id: scope.customerId, refType: 'musteri', type: 'task', subject: nextAction.trim(),
          dueAt: taskDatePayload(nextDate, nextTime), requestId: draft.id,
        }).unwrap();
      }
      setTaskSaved(true);
      setProblem(false);
      setMessage('Sonraki görev kaydedildi.');
    } catch (error) {
      setProblem(true);
      setMessage(errorMessage(error,'Sonraki görev kaydedilemedi.'));
    }
  }

  async function addAttachments(files: File[]) {
    setProblem(false);
    setMessage('');
    if (files.length + attachments.length > 5 || files.reduce((total, file) => total + Math.ceil(file.size / 3) * 4, 0) +
      attachments.reduce((total, file) => total + file.data.length, 0) > 4_000_000) {
      setProblem(true);
      setMessage('En fazla beş dosya ve toplam 3 MB ekleyebilirsiniz.');
      return;
    }
    setBusy(true);
    try {
      const added = await Promise.all(files.map(readFile));
      setAttachments(current => [...current, ...added]);
    } catch {
      setProblem(true);
      setMessage('Ek dosya okunamadı.');
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="E-posta taslağı" className="space-y-3 rounded-lg border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">E-posta taslağı</h3>
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>Kapat</Button>
    </div>
    {preview.taskSubject && <p className="break-words text-sm text-muted-foreground">Görev · {preview.taskSubject}</p>}
    <div className="flex flex-wrap items-end gap-2 text-sm">
      {editable && accounts.gmail && accounts.smtp ? <label className="grid min-w-0 gap-1 font-medium">
        Kimden
        <select className="min-h-9 w-full rounded-md border bg-background px-2 font-normal" value={provider} disabled={busy}
          onChange={event => {
            setSelectedProvider(event.target.value as Provider);
            setConfirm(false);
          }}>
          <option value="gmail">{accounts.gmail} · Gmail</option>
          <option value="smtp">{accounts.smtp} · Kurumsal</option>
        </select>
      </label> : <p className="break-all"><strong>Kimden</strong> {email ?? 'Bir posta hesabı bağlayın'}</p>}
      {editable && !accounts.gmail && <Button asChild size="sm" variant="link"><a href="/api/admin/crm/eposta/google/baslat">Gmail hesabını bağla</a></Button>}
      {editable && !accounts.smtp && <CorporateMailConnection compact />}
    </div>
    {editable && <Button type="button" size="sm" variant="outline" disabled={suggesting.isLoading || busy}
      onClick={() => void requestSuggestion()}>{suggesting.isLoading ? 'Öneri hazırlanıyor…' : 'Yapay zekâ ile taslak öner'}</Button>}
    {editable && suggestion && <section className="space-y-2 rounded-md border p-3 text-sm">
      <h4 className="font-medium">Taslak önerisi</h4>
      <p className="break-words font-medium">{suggestion.subject}</p>
      <p className="whitespace-pre-wrap break-words">{suggestion.text}</p>
      {suggestion.nextAction && <div className="space-y-1">
        <p className="font-medium">Önerilen sonraki adım</p>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{suggestion.nextAction}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={includeNextAction} onChange={event => setIncludeNextAction(event.target.checked)} />
          Sonraki adımı da öneriden al
        </label>
      </div>}
      {suggestion.missing.length > 0 && <ul className="list-disc space-y-1 pl-4">
        {suggestion.missing.map((item, index) => <li key={index}>{item}</li>)}
      </ul>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => {
          setSubject(suggestion.subject);
          setBody(suggestion.text);
          if (includeNextAction && suggestion.nextAction) {
            setNextAction(suggestion.nextAction);
            setShowNextAction(true);
          }
          setSuggestion(null);
        }}>{subject || body ? 'Konu ve metni öneriyle değiştir' : 'Öneriyi kullan'}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setSuggestion(null)}>Vazgeç</Button>
      </div>
    </section>}
    <label className="block text-sm">Kime
      <Input type="email" list={choices} value={recipient} onChange={event => setRecipient(event.target.value)} disabled={!editable || busy} />
      <datalist id={choices}>{preview.contacts.map((contact, index) => <option key={index} value={contact.email}>{contact.name}</option>)}</datalist>
    </label>
    {!recipient && <p className="text-sm text-muted-foreground">Kayıtlı adreslerden seçin ya da doğrulanmış alıcı adresini yazın.</p>}
    <label className="block text-sm">Bilgi (Cc)
      <Input value={cc} onChange={event => setCc(event.target.value)} disabled={!editable || busy} placeholder="Birden çok adresi virgülle ayırın" />
    </label>
    <label className="block text-sm">Konu
      <Input value={subject} maxLength={240} onChange={event => setSubject(event.target.value)} disabled={!editable || busy}/>
    </label>
    <label className="block text-sm">Metin
      <Textarea value={body} rows={7} maxLength={40_000} onChange={event => setBody(event.target.value)} disabled={!editable || busy} />
    </label>
    <label className="block text-sm">Ekler
      <Input type="file" multiple disabled={!editable || busy} onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = '';
        void addAttachments(files);
      }} />
    </label>
    {attachments.length > 0 && <ul className="space-y-1">
      {attachments.map((file, index) => <li key={file.name + index} className="flex flex-wrap items-center justify-between gap-1 text-sm">
        <span className="break-all">{file.name}</span>
        {editable && <Button type="button" size="sm" variant="ghost" disabled={busy}
          onClick={() => setAttachments(current => current.filter((_, n) => n !== index))}>Kaldır</Button>}
      </li>)}
    </ul>}
    {editable && showNextAction && <div className="space-y-1">
      <label className="block text-sm">Sonraki adım
        <Input value={nextAction} maxLength={255} onChange={event => setNextAction(event.target.value)} disabled={busy} />
      </label>
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => {
        setNextAction('');
        setShowNextAction(false);
      }}>Sonraki adımı kaldır</Button>
    </div>}
    {message && <p role={problem ? 'alert' : 'status'} className="break-words text-sm">{message}</p>}
    {draft?.state === 'sent' && <p className="text-sm font-medium">Gönderildi</p>}
    {preview.followup && <p className="text-sm">
      {followupLabels[preview.followup.state]} · {formatCrmDate(preview.followup.due_at)}
    </p>}
    {draft?.state === 'sent' && !taskSaved && !preview.followup && <details open={Boolean(nextAction)} className="space-y-2 rounded-md border p-3">
      <summary>Sonraki adımı planla</summary>
      <label className="block text-sm">Görev<Input value={nextAction} maxLength={255} onChange={event => setNextAction(event.target.value)} /></label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">Tarih<Input type="date" value={nextDate} onChange={event => setNextDate(event.target.value)} /></label>
        <label className="text-sm">Saat (Türkiye)<Input type="time" value={nextTime} onChange={event => setNextTime(event.target.value)} /></label>
      </div>
      {provider === 'gmail' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={condition}
        onChange={event => setCondition(event.target.checked)} />Yanıt gelmezse yetkili araştırmasını başlat</label>}
      {condition && <label className="block text-sm">Araştırma odağı
        <Input value={focus} maxLength={180} onChange={event => setFocus(event.target.value)} />
        {!nextTime && <span className="text-xs text-muted-foreground">Saat seçilmezse yanıt kontrolü Türkiye saatiyle 17.00’de yapılır.</span>}
      </label>}
      <Button type="button" size="sm" disabled={taskCreate.isLoading || scheduled.isLoading || !nextAction.trim() || !nextDate || (condition && !focus.trim())}
        onClick={() => void saveNextAction()}>Sonraki görevi kaydet</Button>
    </details>}
    {editable && <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={busy} onClick={() => void action('save')}>Taslağı kaydet</Button>
      <Button type="button" disabled={busy || !email || !content.to || !content.subject || !content.text.trim()}
        onClick={() => setConfirm(true)}>Gönder…</Button>
    </div>}
    {editable && confirm && <div className="space-y-2 rounded-md border p-2 text-sm">
      <p className="break-all">E-posta {email} hesabından {content.to} adresine gönderilecek{content.cc.length ? ' · Bilgi: ' + content.cc.join(', ') : ''}.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => void action('send')}>Gönderimi onayla</Button>
        <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>Vazgeç</Button>
      </div>
    </div>}
    {(draft?.state === 'sending' || draft?.state === 'unconfirmed') && (provider === 'smtp'
      ? <p role="status" className="text-sm">Gönderimi posta sağlayıcınızdan kontrol edin. Bu taslak yeniden gönderime kapalı.</p>
      : <Button type="button" variant="outline" disabled={busy || !accounts.gmail}
          onClick={() => void action('check')}>Gönderim durumunu kontrol et</Button>)}
  </section>;
}

export default function CompanyMail({ customerId, taskId, onClose }: Scope & { onClose: () => void }) {
  const scope = { customerId, taskId };
  const query = mail.useCrmMailPreviewQuery(scope, { refetchOnMountOrArgChange: true });
  const mailbox = useCrmGmailStatusQuery();
  const corporate = useCorporateMailboxQuery();
  if (query.isError) return <p role="alert" className="text-sm">{errorMessage(query.error, 'E-posta taslağı açılamadı.')}
    <Button type="button" size="sm" variant="link" onClick={() => void query.refetch()}>Yeniden dene</Button></p>;
  if (query.isFetching) return <p role="status" className="text-sm">Taslak açılıyor…</p>;
  if (!query.currentData) return null;
  return <MailForm key={customerId + (taskId ?? '')} scope={scope} preview={query.currentData}
    accounts={{ gmail: mailbox.currentData?.email ?? null, smtp: corporate.currentData?.email ?? null }} onClose={onClose} />;
}

export function CompanyMailReplies({ customerId }: { customerId: string }) {
  const [sync, status] = mail.useCrmMailSyncMutation();
  const [attempted, setAttempted] = useState(false);
  const preview = mail.useCrmMailPreviewQuery({ customerId }, { skip: !attempted });
  const connection = useCrmGmailStatusQuery();
  const corporate = useCorporateMailboxQuery();

  async function check(provider: Provider) {
    try {
      await sync({ customerId, provider }).unwrap();
      if (attempted) void preview.refetch();
      else setAttempted(true);
    } catch {
      // The mutation error is shown beside the control.
    }
  }

  if (!connection.currentData?.email && !corporate.currentData?.readReplies) return null;
  return <div className="space-y-2 text-sm">
    <div className="flex flex-wrap gap-2">
      {connection.currentData?.email && <Button type="button" size="sm" variant="outline" disabled={status.isLoading}
        onClick={() => void check('gmail')}>Gmail yanıtlarını kontrol et</Button>}
      {corporate.currentData?.readReplies && <Button type="button" size="sm" variant="outline" disabled={status.isLoading}
        onClick={() => void check('smtp')}>Kurumsal e-posta yanıtlarını kontrol et</Button>}
    </div>
    {status.error && <p role="alert">{errorMessage(status.error, 'Yanıt kontrolü tamamlanamadı.')}</p>}
    {status.data && <p role="status">
      {status.data.checked ? status.data.replies + ' yeni yanıt geçmişe eklendi.' : 'Bu posta hesabından firmaya gönderilmiş bir Paspas iletisi yok.'}
    </p>}
    {Boolean(preview.currentData?.pending.length) && <details>
      <summary>İnceleme bekleyen yazışmalar</summary>
      <ul>{preview.currentData?.pending.map((row, index) => <li key={index}>
        {row.subject || 'Konusuz ileti'} · {row.sender} · {formatCrmDate(row.received_at)}
      </li>)}</ul>
    </details>}
  </div>;
}
