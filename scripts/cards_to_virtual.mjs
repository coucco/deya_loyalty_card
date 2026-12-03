// Перевод свободных пластиковых номеров в виртуальные (например, тестовые 008-010, которые так и не напечатали):
//   docker compose exec -T app node scripts/cards_to_virtual.mjs /data/deya.db 999000000000008 999000000000009 999000000000010
// Переводятся только свободные номера (не выданы, без гостевого счёта). Остальные пропускаются с причиной.
// После перевода номера выдаются приложением как обычные свободные виртуальные карты.
import { DatabaseSync } from 'node:sqlite';

const [file, ...numbers] = process.argv.slice(2);
if (!file || !numbers.length) { console.error('Использование: node scripts/cards_to_virtual.mjs <файл БД> <номер> [номер...]'); process.exit(2); }
const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE');
try {
  for (const n of numbers) {
    const c = db.prepare('SELECT * FROM cards WHERE number=?').get(n);
    if (!c) { console.log(`${n}: нет в пуле - пропущен`); continue; }
    if (c.kind === 'virtual') { console.log(`${n}: уже виртуальная`); continue; }
    if (c.status !== 'free' || c.user_id) { console.log(`${n}: занята (статус ${c.status}${c.user_id ? ', есть владелец/гостевой счёт' : ''}) - пропущена; отвяжите в админке и запустите снова`); continue; }
    db.prepare("UPDATE cards SET kind='virtual', activation_hash=NULL WHERE number=? AND kind='physical' AND status='free' AND user_id IS NULL").run(n);
    console.log(`${n}: теперь виртуальная (свободна)`);
  }
  db.exec('COMMIT');
} catch (e) { db.exec('ROLLBACK'); console.error('Ошибка, ничего не изменено:', e.message); process.exit(1); }
db.close();
