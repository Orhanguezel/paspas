export function getErrorMessage(error: unknown, fallback: string) {
  const body = (error as { data?: { error?: unknown } } | null)?.data?.error;
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : fallback;
}
