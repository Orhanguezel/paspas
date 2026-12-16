import type { CompanyDesk } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import type { CrmTask } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

export function latestCompanyContact(activities: CompanyDesk['activities']) {
  // The desk API orders by recorded occurrence, with creation time for legacy contacts.
  return activities.find((item) =>
    ['call', 'email', 'meeting', 'whatsapp'].includes(item.type) && item.interaction_kind !== 'attempt',
  );
}

export function nextCompanyTask(tasks: CrmTask[]) {
  // The open-task endpoint already orders dated tasks by due date.
  return tasks.find((task) => task.due_at && !task.needs_clarification) ?? tasks[0];
}

export function companyContactValues(value: string | null) {
  return [...new Set((value ?? '').split(/[,;\r\n]+/).map((part) => part.trim()).filter(Boolean))];
}

export function primaryCompanyContact(name: string | null, contacts: CompanyDesk['contacts']) {
  const normalized = name?.trim().toLocaleLowerCase('tr');
  const matches = contacts.filter((contact) => contact.name.trim().toLocaleLowerCase('tr') === normalized);
  return matches.length === 1 ? matches[0] : undefined;
}
