// Минимальная админка: проценты по точкам, ключи, настройки, пул карт Set10, метрики, поиск клиентов, корректировка, выгрузка карт.
import { $, h, store, fmt, api } from './lib.js';

const app = $('#app');
let token = store.get('deya_admin') || '';
const call = (m, p, body) => api(m, p, { body, token });

function login(msg = '') {
  const t = h('input', { type: 'password', placeholder: 'Токен администратора', style: 'max-width:300px' });
  app.replaceChildren(h('h1', null, 'Администрирование'), h('section', null,
    h('p', null, 'Токен задаётся переменной ADMIN_TOKEN на сервере.'), h('p', { style: 'margin:10px 0' }, t),
    h('button', { class: 'sbtn o', onclick: () => { token = t.value.trim(); store.set('deya_admin', token); load(); } }, 'Войти'),
    h('div', { class: 'err' }, msg)));
}

async function load() {
  try {
    const [pts, stats, audit, pool, mx] = await Promise.all([call('GET', '/api/admin/points'), call('GET', '/api/admin/stats'), call('GET', '/api/admin/audit'),
      call('GET', '/api/admin/cards/pool'), call('GET', '/api/admin/metrics?days=30')]);
    draw(pts, stats, audit.items, pool, mx);
  } catch (e) { if (e.status === 401) { token = ''; store.del('deya_admin'); login('Неверный токен'); } else app.replaceChildren(h('p', null, e.message)); }
}

/**
 * Карточка клиента для поддержки: профиль, карты, баллы, согласия, журнал действий и операции поддержки.
 * Каждое открытие карточки и каждое действие записываются в журнал (кто из поддержки, когда).
 */
async function clientCard(id, box) {
  let c;
  try { c = await call('GET', `/api/admin/users/${id}`); } catch (e) { box.textContent = e.message; return; }
  const u = c.user;
  const act = async (fn, okText) => { try { await fn(); alert(okText); clientCard(id, box); } catch (e) { alert(e.message); } };
  const KIND = { virtual: 'приложение', physical: 'пластик' };
  box.replaceChildren(h('section', { style: 'border:2px solid var(--brand)' },
    h('h3', null, `Профиль ${u.profileId}` + (u.deleted_at ? (u.merged_into ? ` — объединён в ${1000000 + u.merged_into}` : ' — удалён') : '')),
    h('p', null, `Телефон: ${u.phone || (u.stub ? 'нет (гостевой счёт пластика)' : '—')} · имя: ${u.name || '—'} · создан ${u.created_at.slice(0, 10)}`),
    h('p', null, `Баллы: ${fmt(c.account.balance)} (доступно ${fmt(c.account.available)}) · списание в гипермаркете: ${u.auto_redeem ? 'включено' : 'выключено'} · рассылки: ${u.marketing_at ? 'да' : 'нет'}`),
    h('table', null, h('tr', null, ['Карта', 'Тип', 'Статус', 'Привязана', ''].map((x) => h('th', null, x))),
      c.cards.map((k) => h('tr', null, h('td', null, k.number), h('td', null, KIND[k.kind]), h('td', null, k.status), h('td', null, (k.bound_at || '').slice(0, 10)),
        h('td', null, k.kind === 'physical' && k.status === 'active' ? [
          h('button', { class: 'sbtn', onclick: () => act(() => call('POST', `/api/admin/cards/${k.number}/block`, { reason: prompt('Причина блокировки?') || '' }), 'Карта заблокирована') }, 'Заблокировать'), ' ',
          h('button', { class: 'sbtn', onclick: () => confirm('Отвязать карту от профиля? Баллы останутся в профиле.') && act(() => call('POST', `/api/admin/cards/${k.number}/unbind`, { reason: prompt('Причина?') || '' }), 'Карта отвязана') }, 'Отвязать')] : '')))),
    h('p', { style: 'margin-top:10px' },
      h('button', { class: 'sbtn o', onclick: () => { const p = prompt('Новый номер телефона клиента (личность проверена)?'); if (p) act(() => call('POST', `/api/admin/users/${id}/phone`, { phone: p, reason: prompt('Причина (напр. утерян номер)?') || '' }), 'Номер изменён, входы по старому номеру завершены'); } }, 'Сменить телефон'), ' ',
      h('button', { class: 'sbtn', onclick: () => { const f = prompt('ID профиля, который присоединить к этому (его баллы и карты перейдут сюда)?'); if (f && confirm(`Объединить профиль ${f} в ${u.profileId}? Отменить нельзя.`)) act(() => call('POST', `/api/admin/users/${id}/merge`, { from: f, reason: prompt('Причина?') || '' }), 'Профили объединены'); } }, 'Присоединить профиль'), ' ',
      h('button', { class: 'sbtn', onclick: () => box.replaceChildren() }, 'Закрыть')),
    h('h3', { style: 'margin-top:14px' }, 'Операции с баллами'),
    h('table', null, c.history.slice(0, 30).map((e) => h('tr', null, h('td', null, e.created_at.replace('T', ' ').slice(0, 16)), h('td', null, e.type), h('td', null, e.point_name), h('td', null, fmt(e.points))))),
    h('h3', { style: 'margin-top:14px' }, 'Согласия'),
    h('table', null, c.consents.map((x) => h('tr', null, h('td', null, x.created_at.replace('T', ' ').slice(0, 16)), h('td', null, x.kind), h('td', null, x.granted ? 'дал' : 'отозвал'), h('td', null, `версия ${x.version}`), h('td', null, x.channel || 'app')))),
    h('h3', { style: 'margin-top:14px' }, 'Журнал действий'),
    h('table', null, c.audit.slice(0, 40).map((a) => h('tr', null, h('td', null, a.created_at.replace('T', ' ').slice(0, 19)), h('td', null, a.actor), h('td', null, a.action),
      h('td', { style: 'color:var(--muted);font-size:12px' }, (a.detail || '').slice(0, 140)))))));
  box.scrollIntoView({ behavior: 'smooth' });
}

const POOL_NAMES = { virtual: 'виртуальные (QR)', physical: 'пластиковые' };
const STATUS_NAMES = { free: 'свободны', active: 'выданы', closed: 'закрыты', blocked: 'заблокированы' };
/** Автовыдача виртуальных карт: статус, диапазон, вкл/выкл. */
function autoBox(pool, free) {
  if (pool.mode !== 'pool') return '';
  const a = pool.autoVirtual || {};
  const on = h('input', { type: 'checkbox' }); on.checked = !!a.auto;
  const from = h('input', { type: 'text', value: a.from || '', style: 'width:160px' }), to = h('input', { type: 'text', value: a.to || '', style: 'width:160px' });
  const status = a.auto
    ? (a.next ? h('div', null, `Автовыдача: следующий номер ${a.next}, осталось в диапазоне ${fmt(Number(a.left))}.`)
      : h('div', { class: 'err' }, 'Диапазон виртуальных карт исчерпан: расширьте его, иначе новые клиенты останутся без карты.'))
    : (free < 20 ? h('div', { class: 'err' }, `Свободных виртуальных карт: ${free}. Загрузите новые номера или включите автовыдачу.`) : '');
  return h('div', { style: 'margin:8px 0' }, status,
    h('p', null, h('label', null, on, ' выдавать виртуальные карты автоматически по порядку в диапазоне '), from, ' - ', to, ' ',
      h('button', { class: 'sbtn', onclick: async () => { try { await call('PUT', '/api/admin/settings', { auto_virtual: on.checked, virtual_range_from: from.value.trim(), virtual_range_to: to.value.trim() }); load(); } catch (e) { alert(e.message); } } }, 'Сохранить')),
    h('p', { style: 'color:var(--muted);font-size:13px' }, 'Сначала выдаются загруженные свободные номера, потом следующие по порядку. Режим external: в Set10 номера заводить не нужно; для запасного internal весь диапазон должен быть заведён в Set10. Диапазон не должен пересекаться с пластиковым (9991...).'));
}

function poolSection(pool) {
  const kind = h('select', null, h('option', { value: 'virtual' }, 'виртуальные (для QR в приложении)'), h('option', { value: 'physical' }, 'пластиковые'));
  const text = h('textarea', { rows: 4, placeholder: 'По одному номеру в строке', style: 'width:100%;max-width:520px' });
  const from = h('input', { type: 'text', placeholder: 'диапазон: с', style: 'width:160px' }), to = h('input', { type: 'text', placeholder: 'по', style: 'width:160px' });
  const out = h('div');
  const send = async (body) => {
    try { const r = await call('POST', '/api/admin/cards/import', { kind: kind.value, ...body }); out.textContent = `Добавлено: ${r.added}, уже были: ${r.skipped}` + (r.invalid.length ? `, неверные: ${r.invalid.join(', ')}` : '')
      + (r.conflicts.length ? `. ОШИБКА: уже загружены с другим типом (диапазоны виртуальных и пластиковых не должны пересекаться): ${r.conflicts.slice(0, 10).join(', ')}` : '')
; setTimeout(load, 1500); }
    catch (e) { out.textContent = e.message; }
  };
  const blk = h('input', { type: 'text', placeholder: 'номер карты (утеря)', style: 'width:200px' }), bout = h('div');
  const block = async (on) => {
    try { const r = await call('POST', `/api/admin/cards/${encodeURIComponent(blk.value.trim())}/block`, { blocked: on, reason: on ? prompt('Причина?') || '' : '' }); bout.textContent = `Карта ${r.card}: ${r.status === 'blocked' ? 'заблокирована' : 'активна'}`; }
    catch (e) { bout.textContent = e.message; }
  };
  const free = pool.pool.find((p) => p.kind === 'virtual' && p.status === 'free')?.n || 0;
  return h('section', null, h('h3', null, 'Пул карт Set10'),
    h('p', { style: 'color:var(--muted);font-size:13px' }, `Режим выдачи: ${pool.mode === 'pool' ? 'из пула (номера должны быть заведены в Set10 как карты нужного типа)' : 'генерация номеров (только для пробы без Set10)'}.`),
    autoBox(pool, free),
    h('table', null, h('tr', null, ['Тип', 'Статус', 'Карт'].map((x) => h('th', null, x))),
      pool.pool.map((p) => h('tr', null, h('td', null, POOL_NAMES[p.kind] || p.kind), h('td', null, STATUS_NAMES[p.status] || p.status), h('td', null, fmt(p.n))))),
    h('p', { style: 'margin-top:10px' }, kind), h('p', null, text), h('p', null, h('button', { class: 'sbtn o', onclick: () => send({ text: text.value }) }, 'Загрузить список')),
    h('p', null, from, ' ', to, ' ', h('button', { class: 'sbtn', onclick: () => send({ range: { from: from.value.trim(), to: to.value.trim() } }) }, 'Загрузить диапазон')), out,
    h('p', { style: 'margin-top:14px' }, blk, ' ', h('button', { class: 'sbtn', onclick: () => block(true) }, 'Заблокировать карту'), ' ',
      h('button', { class: 'sbtn', onclick: () => block(false) }, 'Разблокировать')), bout);
}
function metricsSection(mx) {
  const t = mx.totals;
  return h('section', null, h('h3', null, 'Метрики за 30 дней'),
    h('div', { class: 'stats' }, [['Активных за 30 дней', t.active30], ['Новых покупателей', t.newBuyers], ['Повторная покупка, %', t.repeatRatePct],
      ['Обязательства, баллов', t.liabilityPoints], ['Согласий на рассылки', t.marketingConsents], ['Списание в гипере включено', t.autoRedeemOn], ['Пластик без привязки', t.unboundPhysicalCards]]
      .map(([n, v]) => h('div', { class: 'stat' }, h('b', null, fmt(v)), n))),
    h('table', { style: 'margin-top:10px' }, h('tr', null, ['День', 'Регистрации', 'Чеков', 'Покупателей', 'Продажи, ₽', 'Начислено', 'Списано'].map((x) => h('th', null, x))),
      mx.daily.slice(0, 31).map((d) => h('tr', null, [d.day, d.registrations, d.receipts, d.buyers, Math.round(d.salesKop / 100), d.accrued, d.redeemed].map((v, i) => h('td', null, i ? fmt(v) : v))))));
}

function draw(pts, stats, audit, pool, mx) {
  const keyBox = h('div');
  const rows = pts.points.map((p) => {
    const a = h('input', { type: 'number', step: '0.01', min: 0, max: 100, value: p.accrualPct });
    const r = h('input', { type: 'number', step: '0.01', min: 0, max: 100, value: p.redeemPct });
    const act = h('input', { type: 'checkbox' }); act.checked = p.active;
    const conf = h('input', { type: 'checkbox', title: 'Списание подтверждается кодом из приложения клиента' }); conf.checked = p.confirmRedeem;
    return h('tr', null, h('td', null, h('b', null, p.name), h('div', { style: 'color:var(--muted);font-size:12px' }, p.id + ' · ' + { earn: 'начисляет', spend: 'списывает', both: 'и то и другое' }[p.kind])),
      h('td', null, a), h('td', null, r), h('td', null, conf), h('td', null, act), h('td', null, p.hasKey ? 'есть' : 'нет'),
      h('td', null,
        h('button', { class: 'sbtn o', onclick: async () => { try { await call('PATCH', '/api/admin/points/' + p.id, { accrualPct: Number(a.value), redeemPct: Number(r.value), active: act.checked, confirmRedeem: conf.checked }); load(); } catch (e) { alert(e.message); } } }, 'Сохранить'),
        h('button', { class: 'sbtn', onclick: async () => { if (!confirm('Выпустить новый ключ? Старый перестанет работать.')) return; const k = await call('POST', `/api/admin/points/${p.id}/rotate-key`); keyBox.replaceChildren(h('div', { class: 'keybox' }, `Ключ точки «${p.name}» (показывается один раз): `, h('b', null, k.apiKey))); } }, 'Новый ключ')));
  });
  const nid = h('input', { type: 'text', placeholder: 'id (latin)' }), nname = h('input', { type: 'text', placeholder: 'Название' });
  const nkind = h('select', null, h('option', { value: 'spend' }, 'списывает'), h('option', { value: 'earn' }, 'начисляет'), h('option', { value: 'both' }, 'оба'));
  const st = pts.settings;
  const rpp = h('input', { type: 'number', step: '0.01', min: 0.01, value: st.rubPerPoint });
  const rnd = h('select', null, h('option', { value: 'half_up' }, 'до ближайшего (half-up)'), h('option', { value: 'floor' }, 'вниз'));
  rnd.value = st.rounding;
  const accD = h('input', { type: 'checkbox' }); accD.checked = st.accrueOnDiscounted;
  const redD = h('input', { type: 'checkbox' }); redD.checked = st.redeemOnDiscounted;
  const p3 = h('input', { type: 'text', value: st.price3ActionIds.join(', '), placeholder: 'пусто = любая скидка Set10', style: 'width:300px' });
  const npp = h('input', { type: 'text', value: (st.noPointsPrices || []).join(', '), placeholder: 'пусто = выкл.', style: 'width:80px' });
  const p3n = h('input', { type: 'text', value: (st.price3Numbers || []).join(', '), placeholder: 'пусто = выкл.', style: 'width:80px' });
  const q = h('input', { type: 'text', placeholder: 'телефон, карта или ID профиля' });
  const found = h('div'), client = h('div');
  const search = async () => {
    const r = await call('GET', '/api/admin/users?q=' + encodeURIComponent(q.value));
    found.replaceChildren(h('table', null, h('tr', null, ['ID профиля', 'Телефон', 'Имя', 'Карты', 'Баллы', 'В резерве', ''].map((x) => h('th', null, x))),
      r.users.map((u) => h('tr', null, h('td', null, h('a', { href: '#', onclick: (e) => { e.preventDefault(); clientCard(u.id, client); } }, u.profileId)),
        h('td', null, u.stub ? 'пластик без привязки' : u.phone), h('td', null, u.name || ''), h('td', null, u.card), h('td', null, fmt(u.balance)), h('td', null, fmt(u.held)),
        h('td', null, h('button', { class: 'sbtn', onclick: async () => {
          const v = prompt('На сколько изменить баллы? (например 100 или -50)'); if (!v) return;
          const why = prompt('Причина?') || '';
          try { await call('POST', `/api/admin/users/${u.id}/adjust`, { points: Number(v), reason: why }); search(); } catch (e) { alert(e.message); }
        } }, 'Корректировка'))))));
  };
  app.replaceChildren(
    h('h1', null, 'Дея — администрирование'),
    h('section', null, h('h3', null, 'Сводка'), h('div', { class: 'stats' },
      [['Клиентов', stats.users], ['Свободных карт в пуле', stats.freeCards], ['Баллов на счетах', stats.totalBalance], ['Начислено сегодня', stats.accruedToday], ['Списано сегодня', stats.redeemedToday], ['Расхождений журнала', stats.mismatches]]
        .map(([t, v]) => h('div', { class: 'stat' }, h('b', null, fmt(v)), t)))),
    h('section', null, h('h3', null, 'Точки и проценты'),
      h('table', null, h('tr', null, ['Точка', 'Начисление, %', 'Макс. оплата баллами, % чека', 'Код подтверждения', 'Активна', 'Ключ', ''].map((x) => h('th', null, x))), rows), keyBox,
      h('p', { style: 'margin-top:12px' }, nid, ' ', nname, ' ', nkind, ' ', h('button', { class: 'sbtn', onclick: async () => { try { await call('POST', '/api/admin/points', { id: nid.value.trim(), name: nname.value.trim(), kind: nkind.value }); load(); } catch (e) { alert(e.message); } } }, 'Добавить точку'))),
    h('section', null, h('h3', null, 'Правила расчёта'),
      h('p', null, '1 балл = ', rpp, ' ₽ · округление: ', rnd),
      h('p', null, 'Цены товара без баллов (не начислять и не списывать), через запятую: ', npp, h('span', { style: 'color:var(--muted);font-size:13px' }, ' - акционная цена 3; цена 2 и обычные товары - с баллами')),
      h('p', null, h('label', null, accD, ' начислять баллы на товары с другими скидками Set10')),
      h('p', null, h('label', null, redD, ' разрешать оплату баллами товаров с другими скидками Set10')),
      h('p', null, 'Акции Set10 «цена 3» (id или guid через запятую): ', p3),
      h('p', null, 'Номера цен товара, которые ставят механики Set10 (цена 2, цена 3), через запятую: ', p3n, h('span', { style: 'color:var(--muted);font-size:13px' }, ' — на таких товарах баллы не списываются, пока Set10 ставит эти цены после скидки баллами (иначе скидка поглощается)')),
      h('p', null, h('button', { class: 'sbtn o', onclick: async () => { try { await call('PUT', '/api/admin/settings', { rub_per_point: rpp.value, rounding: rnd.value,
        accrue_on_discounted: accD.checked, redeem_on_discounted: redD.checked, price3_action_ids: p3.value.split(',').map((x) => x.trim()).filter(Boolean).join(','), price3_number: p3n.value.trim(), no_points_prices: npp.value.trim() }); load(); } catch (e) { alert(e.message); } } }, 'Сохранить'))),
    poolSection(pool), metricsSection(mx),
    h('section', null, h('h3', null, 'Клиенты'), h('p', null, q, ' ', h('button', { class: 'sbtn o', onclick: search }, 'Найти'), ' ',
      h('button', { class: 'sbtn', onclick: async () => {
        const r = await fetch('/api/admin/cards.csv', { headers: { Authorization: 'Bearer ' + token } });
        const a = h('a', { href: URL.createObjectURL(await r.blob()), download: 'cards.csv' }); a.click();
      } }, 'Выгрузить карты (CSV)')), found, client),
    h('section', null, h('h3', null, 'Журнал действий (все участники, последние записи)'),
      h('table', null, audit.slice(0, 30).map((a) => h('tr', null, h('td', null, a.created_at.replace('T', ' ').slice(0, 19)), h('td', null, a.actor), h('td', null, a.action), h('td', { style: 'color:var(--muted);font-size:12px' }, (a.detail || '').slice(0, 120)))))));
  search();
}
token ? load() : login();
