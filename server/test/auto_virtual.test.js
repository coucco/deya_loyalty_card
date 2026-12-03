// Автовыдача виртуальных карт: загруженные номера кончились - следующий номер диапазона по порядку.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helper.js';

let S;
const admin = (m, p, body) => S.call(m, p, { token: S.admin, body });
const me = async (t) => (await S.call('GET', '/api/me', { token: t })).json;
async function register(phone) {
  await S.call('POST', '/api/auth/request-code', { body: { phone } });
  const code = S.sms.outbox.at(-1).text.match(/(\d{4})/)[1];
  return (await S.call('POST', '/api/auth/verify', { body: { phone, code, consents: { pd: true, rules: true } } })).json.token;
}
before(async () => { S = await startApp({ cardIssueMode: 'pool' }); });
after(() => S.stop());

test('сначала загруженные свободные, потом следующие номера диапазона; занятые пропускаются; конец диапазона', async () => {
  await admin('PUT', '/api/admin/settings', { virtual_range_from: '999000000000001', virtual_range_to: '999000000000007' });
  await admin('POST', '/api/admin/cards/import', { kind: 'virtual', text: '999000000000001\n999000000000002' });
  await admin('POST', '/api/admin/cards/import', { kind: 'physical', text: '999000000000004' });   // номер в диапазоне занят пластиком
  const nums = [];
  for (let i = 0; i < 6; i++) nums.push((await me(await register('+7900333100' + i))).card?.number ?? null);
  assert.deepEqual(nums, ['999000000000001', '999000000000002', '999000000000003', '999000000000005', '999000000000006', '999000000000007']);
  const pool = (await admin('GET', '/api/admin/cards/pool')).json;
  assert.equal(pool.autoVirtual.next, null); assert.equal(pool.autoVirtual.left, '0');
  assert.equal((await me(await register('+79003331009'))).card, null);         // диапазон исчерпан - без карты
  await admin('PUT', '/api/admin/settings', { virtual_range_to: '999000000000009' });
  const t = await register('+79003331010');
  assert.equal((await me(t)).card.number, '999000000000008');                 // расширили диапазон
  assert.equal((await S.call('POST', '/api/v1/pos/card/status', { token: await S.makePoint('hypermarket', 'both', 5, 0), body: { card: '999000000000008' } })).json.known, true);
});

test('автовыдача выключена - без загруженных номеров карты нет', async () => {
  await admin('PUT', '/api/admin/settings', { auto_virtual: false });
  assert.equal((await me(await register('+79003332001'))).card, null);
  await admin('PUT', '/api/admin/settings', { auto_virtual: true });
});
