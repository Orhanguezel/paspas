export function internationalPhone(value: string | null | undefined): string | null {
  const phone = value?.trim();
  if (!phone || !/^(?:\+|00)[0-9 .()-]+$/.test(phone)) return null;
  const normalized = phone.replace(/[ .()-]/g, '').replace(/^00/, '+');
  return /^\+[1-9]\d{6,14}$/.test(normalized) ? normalized : null;
}

export function whatsappNumber(phone: string | null | undefined, override?: string | null): string | null {
  return internationalPhone(override || phone);
}
