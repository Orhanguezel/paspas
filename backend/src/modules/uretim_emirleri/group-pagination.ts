import { mamulGrupKey } from '../_shared/mamul';
import type { MamulEmri } from '../_shared/mamul';

type OrderKey = Pick<MamulEmri, 'id' | 'partiNo' | 'mamulUrunId'> & { label: string | null };

// Keep the same subgroup identity as groupProductionOrders. Without a label,
// only orders of the same finished product and batch must stay together.
export function productionPage(rows: OrderKey[], limit: number, requestedPage: number) {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const label = row.label?.trim().normalize('NFC').toLocaleLowerCase('tr');
    const key = label ? 'label:' + label : 'product:' + mamulGrupKey(row);
    const group = groups.get(key) ?? [];
    group.push(row.id);
    groups.set(key, group);
  }

  // The target page size is soft. A single larger group owns its entire page.
  const pages = [{ offset: 0, ids: [] as string[] }];
  let current = pages[0];
  for (const group of groups.values()) {
    if (current.ids.length && current.ids.length + group.length > limit) {
      current = { offset: current.offset + current.ids.length, ids: [] };
      pages.push(current);
    }
    for (const id of group) current.ids.push(id);
  }
  const page = Math.min(requestedPage, pages.length - 1);
  return { ...pages[page], total: rows.length, page, pageCount: pages.length };
}
