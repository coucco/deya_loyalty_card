/**
 * Отправка кодов. Интерфейс: send(phone, text, { ip }). Реальный провайдер подключается через SMS_PROVIDER=http.
 * ip - адрес клиента, запросившего код (для SMS.ru - параметр &ip=, их защита от накрутки): шаблон {ip} в SMS_HTTP_URL,
 * а для sms.ru без {ip} параметр добавляется сам.
 */
export function makeSms(cfg, log = console) {
  const outbox = [];
  if (cfg.smsProvider === 'http') {
    return {
      outbox,
      async send(phone, text, { ip } = {}) {
        try {
          const url = smsUrl(cfg.smsHttpUrl, phone, text, ip);
          const r = await fetch(url, { headers: cfg.smsHttpAuth ? { Authorization: cfg.smsHttpAuth } : {}, signal: AbortSignal.timeout(10000) });
          if (!r.ok) throw new Error('SMS provider HTTP ' + r.status);
          smsRuCheck(await r.text(), phone);
        } catch (e) {
          // причина видна в `docker compose logs app`; номер маскируем, ссылку (в ней api_id) не пишем
          log.error(`СМС НЕ ОТПРАВЛЕНО на +${String(phone).slice(0, 4)}***${String(phone).slice(-2)}: ${e.message}`);
          throw e;
        }
      },
    };
  }
  return { // console / тесты: код виден в логе и в outbox
    outbox,
    async send(phone, text, { ip } = {}) { outbox.push({ phone, text, ip }); log.log(`[SMS→${phone}] ${text}`); },
  };
}

/** Ссылка запроса к провайдеру: подставляет {phone}, {text}, {ip}; для sms.ru без {ip} добавляет &ip=. */
export function smsUrl(template, phone, text, ip) {
  const addr = cleanIp(ip);
  let url = template.replace('{phone}', encodeURIComponent(phone)).replace('{text}', encodeURIComponent(text));
  if (url.includes('{ip}')) url = url.replace('{ip}', encodeURIComponent(addr));
  else if (addr && /(^|\/\/)([\w.-]+\.)?sms\.ru\//.test(url)) url += (url.includes('?') ? '&' : '?') + 'ip=' + encodeURIComponent(addr);
  return url;
}
/** IPv4/IPv6 без префикса ::ffff:; '?' и мусор - пусто. */
function cleanIp(ip) {
  const s = String(ip ?? '').trim().replace(/^::ffff:/, '');
  return /^[0-9a-fA-F:.]{3,45}$/.test(s) ? s : '';
}

/**
 * SMS.ru (и похожие) отвечают HTTP 200 даже при ошибке; при `json=1` в ссылке смотрим статус в теле:
 * {"status":"OK","sms":{"79991234567":{"status":"OK",...}}} или {"status":"ERROR","status_text":"..."}.
 * Тело не JSON (другой провайдер) — считаем, что HTTP 200 достаточно.
 */
export function smsRuCheck(body, phone) {
  let j;
  try { j = JSON.parse(body); } catch { return; }
  if (!j || typeof j !== 'object' || !('status' in j)) return;
  if (j.status !== 'OK') throw new Error('SMS provider: ' + (j.status_text || j.status));
  const one = j.sms && j.sms[phone];
  if (one && one.status !== 'OK') throw new Error('SMS provider: ' + (one.status_text || one.status));
}
