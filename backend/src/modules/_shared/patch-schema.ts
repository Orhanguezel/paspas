import { z, type ZodObject, type ZodType } from 'zod';

function withoutDefault(field: ZodType): ZodType {
  const checks = field.def.checks ?? [];
  const keepChecks = (inner: ZodType): ZodType => (checks.length > 0 ? inner.check(...(checks as Parameters<ZodType['check']>)) : inner);
  if (field instanceof z.ZodDefault || field instanceof z.ZodPrefault) return keepChecks(withoutDefault(field.unwrap() as ZodType));
  if (field instanceof z.ZodOptional) return keepChecks(withoutDefault(field.unwrap() as ZodType).optional());
  if (field instanceof z.ZodNullable) return keepChecks(withoutDefault(field.unwrap() as ZodType).nullable());
  if (field instanceof z.ZodPipe) return keepChecks(withoutDefault(field.in as ZodType).pipe(field.out as ZodType));
  return field;
}

function patchField(key: string, field: ZodType): ZodType {
  const patched = withoutDefault(field);
  if (patched.optional().safeParse(undefined).data !== undefined) throw new Error(`patch_default_not_removed: ${key}`);
  return patched;
}

/**
 * Kısmi güncelleme şeması. Zod 4'te `.partial()`, gönderilmeyen alanı varsayılan değerle doldurur ve kayıttaki
 * değeri ezer. Burada varsayılanlar kaldırılır; yalnız gönderilen alanlar sonuçta yer alır.
 */
export function patchOf<T extends ZodObject>(schema: T): ReturnType<T['partial']> {
  const shape = Object.fromEntries(Object.entries(schema.shape).map(([key, field]) => [key, patchField(key, field as ZodType)]));
  return schema.extend(shape).partial() as ReturnType<T['partial']>;
}
