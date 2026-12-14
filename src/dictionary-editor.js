import { InlineKeyboard } from 'grammy';
import * as db from './db.js';
import { nowSec } from './seats.js';

const fields = { word: '🇩🇪 Deutsch', fa: '🇮🇷 فارسی', en: '🇬🇧 English' };
const key = id => `dict_edit_${id}`;
const decode = value => { try { return JSON.parse(value); } catch { return null; } };
const label = text => String(text || '').replace(/\s+/g, ' ').slice(0, 60);

async function load(DB, batch, id) {
  const row = batch ? await db.getReportWordBatch(DB, id) : await db.getDictionarySuggestion(DB, id);
  if (row?.status !== 'pending') return [];
  return batch ? decode(row.words) || [] : [{
    word: row.word, fa: row.meaning_fa, en: row.meaning_en,
    wrong_fa: decode(row.wrong_fa), wrong_en: decode(row.wrong_en),
  }];
}

// Only the selected field is editable. If an alternative becomes the new correct
// option, swap in the old answer to keep the four vocabulary choices distinct.
export async function saveField(DB, edit, value) {
  const { batch, id, index, field, original } = edit;
  if (!Object.hasOwn(fields, field) || !Number.isInteger(index) || index < 0 || index >= 10) return false;
  const item = (await load(DB, batch, id))[index];
  if (!item || item[field] !== original) return false;
  const alt = `wrong_${field}`;
  const wrong = (item[alt] || []).map(x => x.trim().toLowerCase() === value.toLowerCase() ? original : x);
  let result;
  if (batch) {
    const path = `$[${index}].${field}`;
    const set = field === 'word' ? 'json_set(words, ?, ?)' : 'json_set(words, ?, ?, ?, json(?))';
    const args = field === 'word' ? [path, value] : [path, value, `$[${index}].${alt}`, JSON.stringify(wrong)];
    result = await DB.prepare(`UPDATE report_word_batches SET words=${set}
      WHERE id=? AND status='pending' AND json_extract(words,?)=?`).bind(...args, id, path, original).run();
  } else {
    const column = field === 'word' ? 'word' : `meaning_${field}`;
    const args = field === 'word' ? [value] : [value, JSON.stringify(wrong)];
    result = await DB.prepare(`UPDATE dictionary_suggestions SET ${column}=?${field === 'word' ? '' : `, ${alt}=?`}
      WHERE id=? AND status='pending' AND ${column}=?`).bind(...args, id, original).run();
  }
  return !!result.meta.changes;
}

export async function editChoice(ctx, env, action, id, pos, field) {
  const batch = action === 'wordedit';
  const words = await load(env.DB, batch, id);
  if (!words.length) return ctx.reply('This suggestion has already been reviewed.');
  const path = `a:${action}:${id}`;
  const kb = new InlineKeyboard();
  const back = batch ? `a:wordbatch:${id}` : `a:dv:${id}`;
  await db.delState(env.DB, 0, key(ctx.from.id));
  if (words.length > 1 && pos == null) {
    words.forEach((w, i) => kb.text(`${i+1}. ${label(w.word)}`, `${path}:${i}`).row());
    kb.text('⬅️ Back', back);
    return ctx.editMessageText('Which word do you want to edit?', { reply_markup: kb });
  }
  const index = Number(pos || 0);
  const item = words[index];
  if (!item) return;
  if (!Object.hasOwn(fields, field)) {
    for (const [k, title] of Object.entries(fields)) kb.text(title, `${path}:${index}:${k}`).row();
    kb.text('⬅️ Back', back);
    return ctx.editMessageText(`Which field do you want to change?\n\n🇩🇪 ${item.word}\n🇮🇷 ${item.fa}\n🇬🇧 ${item.en}`, { reply_markup: kb });
  }
  kb.text('✖️ Cancel', back);
  await ctx.editMessageText(`${fields[field]}\n\n${item[field]}\n\nType the replacement below.`, { reply_markup: kb });
  await db.setState(env.DB, 0, key(ctx.from.id), JSON.stringify({
    batch, id, index, field, original: item[field], started: nowSec(), message: ctx.callbackQuery.message.message_id,
  }));
}

export async function finishEdit(ctx, env, text, render) {
  const raw = await db.getState(env.DB, 0, key(ctx.from.id));
  if (!raw) return false;
  const edit = decode(raw);
  if (!edit?.started || nowSec() - edit.started > 900) {
    await db.delState(env.DB, 0, key(ctx.from.id));
    await ctx.reply('Edit expired. Open the suggestion again.');
    return true;
  }
  const value = text.trim();
  const limit = edit.field === 'word' ? 120 : 300;
  if (!value || value.length > limit || /[\r\n]/.test(value)) {
    await ctx.reply(`Send one line of 1–${limit} characters.`);
    return true;
  }
  const saved = await saveField(env.DB, edit, value);
  await db.delState(env.DB, 0, key(ctx.from.id));
  if (!saved) {
    await ctx.reply('Someone already changed or reviewed this suggestion. Reopen it to see the latest version.');
    return true;
  }
  const { body, kb } = await render(edit);
  const opts = { parse_mode: 'HTML', reply_markup: kb, disable_web_page_preview: true };
  await ctx.api.editMessageText(ctx.chat.id, edit.message, body, opts).catch(() => ctx.reply(body, opts));
  await ctx.deleteMessage().catch(() => {});
  return true;
}

// D1 batch is transactional. Both statements match the reviewed snapshot. Repeated
// approvals or concurrent edits cannot duplicate rows or approve unseen changes.
export async function approveBatch(DB, batch, adminId) {
  const now = nowSec();
  const [insert, update] = await DB.batch([
    DB.prepare(`INSERT INTO dictionary_suggestions
      (user_id,word,meaning_fa,meaning_en,meaning_de,wrong_fa,wrong_en,wrong_de,created_at,status)
      SELECT b.user_id, json_extract(j.value,'$.word'), json_extract(j.value,'$.fa'),
        json_extract(j.value,'$.en'), json_extract(j.value,'$.de'), json_extract(j.value,'$.wrong_fa'),
        json_extract(j.value,'$.wrong_en'), json_extract(j.value,'$.wrong_de'), ?, 'approved'
      FROM report_word_batches b,json_each(b.words) j WHERE b.id=? AND b.status='pending' AND b.words=?`)
      .bind(now,batch.id,batch.words),
    DB.prepare("UPDATE report_word_batches SET status='approved',reviewed_by=?,reviewed_at=? WHERE id=? AND status='pending' AND words=?")
      .bind(adminId,now,batch.id,batch.words),
  ]);
  return !!(update.meta.changes && insert.meta.changes);
}
