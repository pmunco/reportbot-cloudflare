// All user-facing texts for the private chat (fa / en / de).
// Admin texts are English only.

export const LANGS = { fa: 'پارسی', en: 'English', de: 'Deutsch' };

const S = {
  pick_lang: {
    en: '🌐 Please choose your language\nلطفاً زبان خود را انتخاب کنید\nBitte wähle deine Sprache',
    de: '🌐 Please choose your language\nلطفاً زبان خود را انتخاب کنید\nBitte wähle deine Sprache',
    fa: '🌐 Please choose your language\nلطفاً زبان خود را انتخاب کنید\nBitte wähle deine Sprache',
  },

  // ---- EDIT YOUR RULES HERE ----
  rules: {
    en: `📜 Rules

1. Only German in the group. Persian/Arabic messages are deleted automatically.
2. Post a daily report with the tag #bericht (minimum length applies).
3. Copied reports are rejected.
4. Your invite link is personal and valid for 1 hour. Anyone who joins without it is removed.
5. Be respectful.`,
    de: `📜 Regeln

1. In der Gruppe nur Deutsch. Persische/arabische Nachrichten werden automatisch gelöscht.
2. Poste täglich einen Bericht mit dem Tag #bericht (Mindestlänge beachten).
3. Kopierte Berichte werden abgelehnt.
4. Dein Einladungslink ist persönlich und 1 Stunde gültig. Wer ohne ihn beitritt, wird entfernt.
5. Sei respektvoll.`,
    fa: `📜 قوانین

۱. در گروه فقط آلمانی بنویسید. پیام‌های فارسی/عربی به‌طور خودکار حذف می‌شوند.
۲. هر روز یک گزارش با هشتگ #bericht ارسال کنید (حداقل طول رعایت شود).
۳. گزارش‌های کپی‌شده رد می‌شوند.
۴. لینک دعوت شما شخصی است و فقط ۱ ساعت اعتبار دارد. هر کسی بدون آن وارد شود حذف می‌شود.
۵. محترمانه رفتار کنید.`,
  },
  rules_btn: {
    en: '✅ I have read and accept the rules',
    de: '✅ Ich habe die Regeln gelesen und akzeptiert',
    fa: '✅ قوانین را خواندم و می‌پذیرم',
  },

  menu: { en: '🏠 Main menu', de: '🏠 Hauptmenü', fa: '🏠 منوی اصلی' },
  b_level: { en: '🎓 Choose level', de: '🎓 Niveau wählen', fa: '🎓 انتخاب سطح' },
  b_change: { en: '🔄 Change level', de: '🔄 Niveau wechseln', fa: '🔄 تغییر سطح' },
  b_queue: { en: '⏳ Queue position', de: '⏳ Warteposition', fa: '⏳ جایگاه در صف' },
  b_streak: { en: '🔥 My streak', de: '🔥 Meine Serie', fa: '🔥 رکورد من' },
  b_lb: { en: '🏆 Leaderboard', de: '🏆 Rangliste', fa: '🏆 جدول رتبه‌بندی' },
  b_rem: { en: '⏰ Reminders: {state}', de: '⏰ Erinnerungen: {state}', fa: '⏰ یادآوری: {state}' },
  b_lang: { en: '🌐 Language', de: '🌐 Sprache', fa: '🌐 زبان' },
  b_rules: { en: '📜 Rules', de: '📜 Regeln', fa: '📜 قوانین' },
  b_help: { en: '❓ Help', de: '❓ Hilfe', fa: '❓ راهنما' },
  b_back: { en: '⬅️ Back', de: '⬅️ Zurück', fa: '⬅️ بازگشت' },
  b_join: { en: '➡️ Join {level} group', de: '➡️ {level}-Gruppe beitreten', fa: '➡️ ورود به گروه {level}' },
  on: { en: 'on', de: 'an', fa: 'روشن' },
  off: { en: 'off', de: 'aus', fa: 'خاموش' },

  pick_level: { en: 'Which level are you?', de: 'Welches Niveau hast du?', fa: 'سطح شما چیست؟' },
  pick_new_level: { en: 'Choose your new level:', de: 'Wähle dein neues Niveau:', fa: 'سطح جدید خود را انتخاب کنید:' },

  invite: {
    en: '🎟 A seat in the {level} group is ready for you.\nThis link works only for you and expires in 1 hour.',
    de: '🎟 Ein Platz in der {level}-Gruppe ist für dich reserviert.\nDer Link gilt nur für dich und ist 1 Stunde gültig.',
    fa: '🎟 یک صندلی در گروه {level} برای شما آماده است.\nاین لینک فقط برای شماست و ۱ ساعت اعتبار دارد.',
  },
  invite_sent: {
    en: '🎟 Seat found! Your personal link is in the message below.',
    de: '🎟 Platz gefunden! Dein persönlicher Link steht in der Nachricht unten.',
    fa: '🎟 صندلی پیدا شد! لینک شخصی شما در پیام پایین است.',
  },
  invite_expired: {
    en: '⌛ Your link expired. Tap «Choose level» to request a new one.',
    de: '⌛ Dein Link ist abgelaufen. Tippe auf «Niveau wählen», um einen neuen anzufordern.',
    fa: '⌛ لینک شما منقضی شد. برای دریافت لینک جدید «انتخاب سطح» را بزنید.',
  },
  queued: {
    en: '⏳ The {level} group is full. You are number {pos} in the queue.\nYou will get your link here as soon as a seat is free.',
    de: '⏳ Die {level}-Gruppe ist voll. Du bist Nummer {pos} in der Warteschlange.\nDeinen Link bekommst du hier, sobald ein Platz frei ist.',
    fa: '⏳ گروه {level} پر است. شما نفر {pos} در صف هستید.\nهمین که جایی خالی شود، لینک را همین‌جا دریافت می‌کنید.',
  },
  already_queued: {
    en: '⏳ You are already in the queue for {level}: number {pos}.',
    de: '⏳ Du bist schon in der Warteschlange für {level}: Nummer {pos}.',
    fa: '⏳ شما از قبل در صف {level} هستید: نفر {pos}.',
  },
  already_member: {
    en: '✅ You are already in the {level} group.',
    de: '✅ Du bist schon in der {level}-Gruppe.',
    fa: '✅ شما از قبل در گروه {level} هستید.',
  },
  queue_none: { en: 'You are not in any queue.', de: 'Du bist in keiner Warteschlange.', fa: 'شما در هیچ صفی نیستید.' },

  change_wait: {
    en: '🔒 You can change your level only once a week. Try again in {days} day(s).',
    de: '🔒 Du kannst dein Niveau nur einmal pro Woche wechseln. Versuche es in {days} Tag(en) erneut.',
    fa: '🔒 تغییر سطح فقط هفته‌ای یک بار ممکن است. {days} روز دیگر دوباره تلاش کنید.',
  },
  change_no_level: { en: 'Please choose a level first.', de: 'Bitte wähle zuerst ein Niveau.', fa: 'ابتدا یک سطح انتخاب کنید.' },
  change_same: { en: 'That is already your level.', de: 'Das ist schon dein Niveau.', fa: 'این همان سطح فعلی شماست.' },
  level_changed: { en: '🔄 Level changed to {level}.', de: '🔄 Niveau gewechselt zu {level}.', fa: '🔄 سطح به {level} تغییر کرد.' },

  streak: {
    en: '🔥 Current streak: {n} day(s)\n📅 Last 7 days: {w}/7',
    de: '🔥 Aktuelle Serie: {n} Tag(e)\n📅 Letzte 7 Tage: {w}/7',
    fa: '🔥 رکورد فعلی: {n} روز\n📅 ۷ روز اخیر: {w}/7',
  },
  not_in_group: { en: 'Join a group first to see this.', de: 'Tritt zuerst einer Gruppe bei.', fa: 'ابتدا عضو یک گروه شوید.' },
  lb_title: { en: '🏆 Leaderboard', de: '🏆 Rangliste', fa: '🏆 جدول رتبه‌بندی' },
  lb_hint: { en: '🔥 streak · last 7 days', de: '🔥 Serie · letzte 7 Tage', fa: '🔥 رکورد · ۷ روز اخیر' },
  reminder: {
    en: '⏰ Reminder: you have not posted today\'s #bericht yet.',
    de: '⏰ Erinnerung: Du hast heute noch keinen #bericht gepostet.',
    fa: '⏰ یادآوری: امروز هنوز گزارش #bericht ارسال نکرده‌اید.',
  },

  warn_missed: {
    en: '⚠️ Warning: you missed {n} of {limit} allowed report days this month. At {limit} you are removed from the group.',
    de: '⚠️ Warnung: Du hast diesen Monat {n} von {limit} erlaubten Berichtstagen verpasst. Bei {limit} wirst du aus der Gruppe entfernt.',
    fa: '⚠️ هشدار: این ماه {n} روز از {limit} روز مجاز را گزارش نداده‌اید. با رسیدن به {limit} از گروه حذف می‌شوید.',
  },
  kicked_missed: {
    en: '🚫 You were removed from the group after missing {limit} report days this month. You can request a seat again after 7 days.',
    de: '🚫 Du wurdest aus der Gruppe entfernt, weil du diesen Monat {limit} Berichtstage verpasst hast. Nach 7 Tagen kannst du erneut einen Platz anfragen.',
    fa: '🚫 به دلیل نداشتن گزارش در {limit} روز این ماه از گروه حذف شدید. بعد از ۷ روز می‌توانید دوباره درخواست دهید.',
  },

  cooldown: {
    en: '⏳ You were removed for missed reports. You can request a seat again in {days} day(s).',
    de: '⏳ Du wurdest wegen verpasster Berichte entfernt. In {days} Tag(en) kannst du erneut einen Platz anfragen.',
    fa: '⏳ به دلیل نداشتن گزارش حذف شده‌اید. {days} روز دیگر می‌توانید دوباره درخواست دهید.',
  },

  help_general: {
    en: `👤 General commands
/start – open the menu (language, rules, level)
/help – this help
/status – show the 7-day status grid (inside a group)
/flag – reply to a report with it to flag it (3 flags invalidate it)

Everything else works with the buttons in the private chat with me.`,
    de: `👤 Allgemeine Befehle
/start – Menü öffnen (Sprache, Regeln, Niveau)
/help – diese Hilfe
/status – 7-Tage-Übersicht anzeigen (in einer Gruppe)
/flag – als Antwort auf einen Bericht, um ihn zu melden (3 Meldungen machen ihn ungültig)

Alles andere läuft über die Buttons im privaten Chat mit mir.`,
    fa: `👤 دستورهای عمومی
/start – باز کردن منو (زبان، قوانین، سطح)
/help – همین راهنما
/status – نمایش جدول ۷ روزه (داخل گروه)
/flag – روی یک گزارش ریپلای کنید تا گزارش شود (۳ گزارش، آن را باطل می‌کند)

بقیه کارها با دکمه‌ها در چت خصوصی با من انجام می‌شود.`,
  },
};

export const ADMIN_HELP = `🛠 Admin only
/panel – admin panel in private chat (summary, groups, excuses, character limit)
/addgroup – inside a group: register it as a level group (A2 / B1 / B2-C1)
/addgroup exclusive – private group: no queue, no seat limit, no kicking of joiners; you add people yourself
/removegroup – inside a group: unregister it
/invalidate – reply to a report to invalidate it`;

export function t(lang, key, vars = {}) {
  const entry = S[key];
  if (!entry) return key;
  let s = entry[lang] ?? entry.en;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function helpText(lang) {
  return t(lang, 'help_general') + '\n\n' + ADMIN_HELP;
}
