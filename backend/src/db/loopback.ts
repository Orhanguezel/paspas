const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|::1)$/i;

/** mysql2 aynı makinedeki sunucudan bile açık izin ister; ağ üzerindeki sunucuda bu izin verilmez. */
export function isLoopbackHost(host: string | undefined): boolean {
  return LOOPBACK.test(host ?? '');
}
