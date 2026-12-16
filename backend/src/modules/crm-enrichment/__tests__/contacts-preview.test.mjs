import test from "node:test";
import assert from "node:assert/strict";
import { planContactsPreview, requireFreshContacts } from "../contacts-preview.ts";

const person = {
  customer_id: "A", id: "p", name: "IŞIK Örnek", title: "Test",
  email: "p@example.invalid", phone: "+12025550100",
  linkedin_url: "https://www.linkedin.com/in/test-p/", source_ref: "ilk",
};
const other = { customer_id: "A", id: "q", name: "Deneme İki", email: "q@example.invalid" };
const states = ["A", "B"].map(id => ({
  company: { id, kod: id, ad: id, email: "office@example.invalid" },
  revision: "r1", contacts: id === "A" ? [person, other] : [],
}));
const row = { customerId: "A", name: " ışık   örnek ", note: "Yeni" };
const run = (rows, approvals = []) => planContactsPreview(states, rows, approvals);
const changes = plan => plan.items.flatMap(item => item.contactProposals);

test("tek kişi üç ayrı kimlikle bulunur, girdiler değişmez", () => {
  const copy = structuredClone(states);
  for (const identity of [{ name: row.name }, { email: " P@EXAMPLE.INVALID " },
    { linkedin: "https://linkedin.com/in/TEST-P?trk=x" }]) {
    const [proposal] = changes(run({ customerId: "A", ...identity, note: "Yeni" }));
    assert.equal(proposal.contactId, "p");
    assert.deepEqual(proposal.changes, [{ field: "note", before: null, value: "Yeni" }]);
  }
  assert.deepEqual(states, copy);
});

test("çoklu firma, çoklu kişi, aynı partide tekrar ve tekrar çalıştırma", () => {
  const fresh = { customerId: "A", name: "Örnek Üç", title: "Test", email: "x@example.invalid",
    phone: "+12025550101", whatsapp: "+12025550102", linkedin: "https://linkedin.com/in/test-x",
    source: "örnek", note: "Yeni" };
  const rows = [row, fresh, { ...fresh, name: " ÖRNEK  ÜÇ " }, { ...fresh, customerId: "B" }];
  const plan = run(rows);
  assert.deepEqual(run(rows), plan);
  assert.deepEqual(plan.items.map(i => i.contactProposals.length), [2, 1]);
  assert.equal(changes(plan)[1].changes.length, 8);
  assert.equal(new Set(changes(plan).map(p => p.id)).size, 3);
  assert.equal(changes(run({ ...row, note: undefined, phone: person.phone })).length, 0);
});

test("onay firma, kişi, sürüm, alan ve iki değere bağlı", () => {
  const input = { ...row, title: "Yeni", phone: "+12025550109", source: "ikinci" };
  const approval = { customerId: "A", contactId: "p", revision: "r1", field: "title", before: "Test", value: "Yeni" };
  const fields = a => changes(run(input, [a]))[0].changes.map(c => c.field);
  for (const patch of [{ customerId: "B" }, { contactId: "q" }, { revision: "r0" },
    { before: "x" }, { value: "x" }, { field: "phone" }])
    assert.deepEqual(fields({ ...approval, ...patch }), ["note"]);
  assert.deepEqual(fields(approval), ["title", "note"]);
});

test("çelişki, başka firma, genel adres ve hatalı satırlar izole edilir", () => {
  const bad = [null, {}, { customerId: "A", phone: person.phone },
    { ...row, customerId: "B", contactId: "p" }, { ...row, contactId: "q" },
    { ...row, email: other.email }, { ...row, email: " OFFICE@example.invalid " },
    { ...row, email: "info@example.invalid" }, { ...row, title: " " }, { ...row, phone: null },
    { ...row, linkedin: "https://linkedin.com.evil/in/a" }, { ...row, email: "x" },
    { ...row, whatsapp: "abc" }, { ...row, customerId: "C" }];
  for (const input of bad) {
    const plan = run(input);
    assert.equal(changes(plan).length, 0);
    assert.equal(plan.review.length, 1);
  }
  assert.equal(changes(run([...bad, { customerId: "B", name: "Örnek Dört" }])).length, 1);
});

test("aynı adı taşıyan kayıtlar ve parti içi çelişkiler incelemeye kalır", () => {
  const ambiguous = { ...states[0], contacts: [person, { ...other, name: person.name }] };
  assert.equal(changes(planContactsPreview([ambiguous], row)).length, 0);
  for (const rows of [[row, { ...row, note: "Farklı" }],
    [row, { customerId: "A", email: person.email, note: "Farklı" }],
    ["Bir Test", "İki Test"].map(name => ({ customerId: "B", name, email: "x@example.invalid" }))]) {
    assert.equal(changes(run(rows)).length, 0);
    assert.equal(run(rows).review.length, 2);
  }
});

test("firma kaybolduğunda veya sürüm değiştiğinde tekrar inceleme gerekir", () => {
  const plan = run(row);
  requireFreshContacts(plan, states);
  assert.throws(() => requireFreshContacts(plan, []), /incele/i);
  assert.throws(() => requireFreshContacts(plan, [{ ...states[0], revision: "r2" }]), /incele/i);
});

test("açık kişi seçiminde onaysız e-posta korunur, boş açıklama doldurulur", () => {
  const plan = run({ ...row, contactId: "p", email: "new@example.invalid" });
  assert.deepEqual(changes(plan)[0].changes.map(c => c.field), ["note"]);
  assert.equal(plan.review[0].field, "email");
});

test("son satır iki ayrı hedefi bağlarsa önceki öneriler de durur", () => {
  const plan = run([row, { customerId: "A", email: other.email, note: "Yeni" },
    { customerId: "A", name: row.name, email: other.email }]);
  assert.equal(changes(plan).length, 0);
  assert.equal(plan.review.length, 3);
});

test("kaydedilmiş öneri yeni sürümde tekrar üretilmez", () => {
  const updated = { ...states[0], revision: "r2", contacts: [{ ...person, note: row.note }, other] };
  assert.deepEqual(changes(planContactsPreview([updated], row)), []);
});
