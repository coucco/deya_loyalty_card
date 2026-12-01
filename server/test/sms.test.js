import test from 'node:test';
import assert from 'node:assert/strict';
import { smsRuCheck, makeSms, smsUrl } from '../src/sms.js';
import http from 'node:http';

test('SMS.ru: ошибка внутри ответа HTTP 200 распознаётся', () => {
  assert.doesNotThrow(() => smsRuCheck('{"status":"OK","sms":{"79991234567":{"status":"OK","sms_id":"1"}}}', '79991234567'));
  assert.throws(() => smsRuCheck('{"status":"ERROR","status_code":200,"status_text":"Неправильный api_id"}', '79991234567'), /api_id/);
  assert.throws(() => smsRuCheck('{"status":"OK","sms":{"79991234567":{"status":"ERROR","status_text":"Недостаточно средств"}}}', '79991234567'), /средств/);
  assert.doesNotThrow(() => smsRuCheck('100\n201523-1000007', '79991234567'));   // не JSON — другой провайдер
});

test('ошибка провайдера пишется в лог с причиной, без api_id и полного номера', async () => {
  const srv = http.createServer((req, res) => { res.writeHead(200); res.end('{"status":"ERROR","status_text":"Недостаточно средств на лицевом счету"}'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const lines = [];
  const sms = makeSms({ smsProvider: 'http', smsHttpUrl: `http://127.0.0.1:${srv.address().port}/send?api_id=SECRET&to={phone}&msg={text}&json=1` },
    { log() {}, error: (m) => lines.push(m) });
  await assert.rejects(() => sms.send('79991234567', 'Код 1234'), /средств/);
  srv.close();
  assert.equal(lines.length, 1);
  assert.match(lines[0], /СМС НЕ ОТПРАВЛЕНО.*Недостаточно средств/);
  assert.ok(!lines[0].includes('SECRET') && !lines[0].includes('79991234567'));
});

test('SMS.ru: IP клиента уходит в &ip= (шаблоном {ip} или автоматически для sms.ru)', () => {
  const t = 'https://sms.ru/sms/send?api_id=X&to={phone}&msg={text}&json=1&from=Deya';
  assert.equal(smsUrl(t, '79991234567', 'Код 1', '::ffff:5.35.45.118'), 'https://sms.ru/sms/send?api_id=X&to=79991234567&msg=%D0%9A%D0%BE%D0%B4%201&json=1&from=Deya&ip=5.35.45.118');
  assert.ok(smsUrl(t.replace('&from=Deya', '&ip={ip}'), '7999', 'x', '10.0.0.1').endsWith('&ip=10.0.0.1'));
  assert.ok(!smsUrl(t, '7999', 'x', '?').includes('ip='));                     // адрес неизвестен - без ip
  assert.ok(!smsUrl('https://other.example/send?to={phone}&t={text}', '7999', 'x', '1.2.3.4').includes('ip='));   // чужой провайдер - не трогаем
});

test('IP клиента передаётся в отправку кода входа', async () => {
  const { startApp } = await import('./helper.js');
  const S = await startApp();
  await S.call('POST', '/api/auth/request-code', { body: { phone: '+79991110011' } });
  assert.ok(S.sms.outbox.at(-1).ip);   // адрес клиента (127.0.0.1) дошёл до отправителя
  S.stop();
});
