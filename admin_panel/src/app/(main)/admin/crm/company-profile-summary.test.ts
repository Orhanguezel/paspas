import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CompanyContact, CompanyDesk } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import type { CrmTask } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import {
  companyContactValues,
  latestCompanyContact,
  nextCompanyTask,
  primaryCompanyContact,
} from './company-profile-summary';

test('a later contact attempt and unrelated events do not replace a completed legacy contact', () => {
  const legacy: CompanyDesk['activities'][number] = {
    id: 'legacy', type: 'call', subject: 'Görüşme', body: null, result: 'Yanıt alındı',
    done: 0, done_at: null, due_at: null, planned_start_at: null, created_at: '2026-11-25',
  };
  const events = [
    { ...legacy, id: 'note', type: 'note' },
    { ...legacy, id: 'attempt', interaction_kind: 'attempt' },
    legacy,
  ];
  assert.equal(latestCompanyContact(events), legacy);
  assert.equal(latestCompanyContact(events.slice(0, 2)), undefined);
});

test('the first scheduled task takes priority over an unclear date and undated tasks remain available', () => {
  const undated: CrmTask = {
    id: 'undated', subject: 'Takip et', type: 'task', created_at: '2026-11-25',
    ref_type: 'musteri', ref_id: 'company', company_id: 'company', company_name: 'Örnek',
    deal_title: null, due_at: null, body: null, done: 0, result: null, waiting_on_customer: 0, owner_user_id: null,
  };
  const unclear = { ...undated, id: 'unclear', due_at: '2026-11-26', needs_clarification: 1 };
  const next = { ...undated, id: 'next', due_at: '2026-11-27', owner_name: 'Satış' };
  const later = { ...next, id: 'later', due_at: '2026-11-28' };
  assert.equal(nextCompanyTask([unclear, next, later, undated]), next);
  assert.equal(nextCompanyTask([undated]), undated);
  assert.equal(nextCompanyTask([]), undefined);
});

test('legacy contact strings preserve distinct values and primary names require a unique match', () => {
  assert.deepEqual(companyContactValues(' sales@example.test;info@example.test\nsales@example.test, '),
    ['sales@example.test', 'info@example.test']);
  assert.deepEqual(companyContactValues('+40 (21) 123 4567, +40 722 123 456'),
    ['+40 (21) 123 4567', '+40 722 123 456']);
  assert.deepEqual(companyContactValues(null), []);
  const primary: CompanyContact = {
    id: 'primary', name: 'İlgili Kişi', title: null, email: null, phone: null, linkedin_url: null,
    note: null, whatsapp_enabled: null, whatsapp_phone: null,
  };
  assert.equal(primaryCompanyContact(' ilgili kişi ', [primary]), primary);
  assert.equal(primaryCompanyContact(primary.name, [primary, { ...primary, id: 'duplicate' }]), undefined);
});
