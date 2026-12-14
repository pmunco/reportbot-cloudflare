import { todayTehran } from './logic.js';

// Deduplicated awards. Positive entries build lifetime and quarter scores.
// Only the signed balance is spendable. No V3 action charges a learner.
export function credit(DB, key, userId, amount, reason, date = todayTehran()) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError('Invalid credit');
  return DB.prepare('INSERT OR IGNORE INTO points_ledger(event_key,user_id,amount,reason,earned_day) VALUES(?,?,?,?,?)')
    .bind(key,userId,amount,reason,date);
}

export async function spend(DB, key, userId, cost, reason) {
  if (!Number.isSafeInteger(cost) || cost <= 0 || !key) throw new RangeError('Invalid debit');
  const result = await DB.prepare(`INSERT OR IGNORE INTO points_ledger(event_key,user_id,amount,reason,earned_day)
    SELECT ?,?,?,?,? WHERE (SELECT COALESCE(SUM(amount),0) FROM points_ledger WHERE user_id=?) >= ?`)
    .bind(`spend:${userId}:${key}`,userId,-cost,reason,todayTehran(),userId,cost).run();
  return !!result.meta.changes;
}

export async function points(DB,userId,date = todayTehran()) {
  const year = date.slice(0,4);
  const month = Math.floor((Number(date.slice(5,7))-1)/3)*3+1;
  const start = `${year}-${String(month).padStart(2,'0')}-01`;
  const end = new Date(Date.UTC(+year,month+2,1)).toISOString().slice(0,10);
  return DB.prepare(`SELECT COALESCE(SUM(MAX(0,amount)),0) AS lifetime, COALESCE(SUM(amount),0) AS balance,
    COALESCE(SUM(CASE WHEN earned_day>=? AND earned_day<? THEN MAX(0,amount) ELSE 0 END),0) AS season
    FROM points_ledger WHERE user_id=?`).bind(start,end,userId).first();
}

export function pointsText(lang,p) {
  const labels = {
    en:['My points','Lifetime','Available','This quarter','+1 per daily report, +10 for the theme, +1 per correct vocabulary or reading answer on another author’s report.'],
    de:['Meine Punkte','Insgesamt','Verfügbar','Dieses Quartal','+1 pro Tagesbericht, +10 für das Thema, +1 pro richtiger Vokabelantwort oder Leseantwort zu fremden Berichten.'],
    fa:['امتیازهای من','کل امتیازها','قابل استفاده','سه‌ماههٔ جاری','هر گزارش روزانه ۱ امتیاز، موضوع روز ۱۰ امتیاز اضافه، هر پاسخ درست به واژگان یا درک مطلب گزارش دیگران ۱ امتیاز.'],
  }[lang] || [];
  return `⭐ ${labels[0]}\n\n${labels[1]}  ·  ${p.lifetime}\n${labels[2]}  ·  ${p.balance}\n${labels[3]}  ·  ${p.season}\n\n${labels[4]}`;
}
