import nodemailer from 'nodemailer';
import { z } from 'zod';

const address = z.string().email().max(254).regex(/^[!-~]+$/);
const base64File = z.string().max(4_000_000).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
export const mailContentSchema = z.object({
  to: z.union([address, z.literal('')]),
  cc: z.array(address).max(5),
  subject: z.string().trim().max(240).refine(text => !/[\r\n]/.test(text)),
  text: z.string().max(40_000),
  nextAction: z.string().trim().max(255).default(''),
  attachments: z.array(z.object({
    name: z.string().min(1).max(180).regex(/^[^/\\\x00-\x1f\x7f]+$/),
    data: base64File,
  })).max(5).refine(files => files.reduce((total, file) => total + file.data.length, 0) <= 4_000_000),
});

export type MailContent = z.infer<typeof mailContentSchema>;
export const gmailLocation = 'https://gmail.googleapis.com/gmail/v1/users/me';
const mimeTransport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows', disableFileAccess: true, disableUrlAccess: true });

export const messageId = (id: string, sender: string) => `paspas-crm-${id}@${sender.split('@')[1]}`;

export async function buildCrmMessage(content: MailContent, sender: string, id: string) {
  const result = await mimeTransport.sendMail({
    from: sender,
    to: content.to,
    cc: content.cc,
    subject: content.subject,
    text: content.text,
    messageId: '<' + messageId(id, sender) + '>',
    attachments: content.attachments.map(file => ({ filename: file.name, content: Buffer.from(file.data, 'base64') })),
  });
  return (result.message as Buffer).toString('base64url');
}

const header = z.object({ name: z.string(), value: z.string() });
type MessagePart = { mimeType?: string; headers?: z.infer<typeof header>[]; body?: { data?: string }; parts?: MessagePart[] };
const part: z.ZodType<MessagePart> = z.lazy(() => z.object({
  mimeType: z.string().optional(), headers: z.array(header).optional(),
  body: z.object({ data: z.string().optional() }).optional(), parts: z.array(part).optional(),
}));
export const gmailMessage = z.object({
  id: z.string().min(1).max(128), threadId: z.string().min(1).max(128),
  internalDate: z.string().regex(/^\d{10,15}$/).optional(), payload: part.optional(),
});

function plainText(payload: MessagePart): string {
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64url').toString('utf8').slice(0, 40_000);
  }
  return (payload.parts ?? []).filter(child => child.mimeType !== 'message/rfc822')
    .map(plainText).find(Boolean) ?? '';
}

export function inspectCrmReply(message: z.infer<typeof gmailMessage>, originalMessageId: string, participants: string[], sender: string) {
  if (!message.payload || !message.internalDate) return null;
  const headers = new Map((message.payload.headers ?? []).map(item => [item.name.toLowerCase(), item.value]));
  const from = (headers.get('from') ?? '').match(/<([^<>]+)>\s*$/)?.[1] ?? headers.get('from') ?? '';
  const mail = address.safeParse(from.trim().toLowerCase());
  if (!mail.success || mail.data === sender.toLowerCase()) return null;

  const referenced = [headers.get('in-reply-to'), headers.get('references')]
    .some(value => value?.toLowerCase().split(/\s+/).includes('<' + originalMessageId.toLowerCase() + '>'));
  const deliveryFailure = /report-type\s*=\s*"?delivery-status/i.test(headers.get('content-type') ?? '') ||
    /\b(?:mailer-daemon|postmaster)@/i.test(mail.data);
  const automatic = /^(auto-replied|auto-generated)(?:\s*;|$)/i.test(headers.get('auto-submitted') ?? '') ||
    /^(bulk|list|junk)$/i.test(headers.get('precedence') ?? '');
  const kind = !referenced ? 'review' : deliveryFailure ? 'delivery_failure' : automatic ? 'automatic' :
    participants.some(person => person.toLowerCase() === mail.data) ? 'reply' : 'review';
  return {
    id: message.id, sender: mail.data, kind, subject: (headers.get('subject') ?? '').slice(0, 255),
    body: plainText(message.payload),
    occurredAt: new Date(Number(message.internalDate)),
  };
}
