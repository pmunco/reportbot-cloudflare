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
3. Your report does NOT have to be perfect – the point is to learn. Write it yourself first, then check and correct it with an AI and post the corrected, perfect version as your report.
4. Send /prompt to me in this chat to get a ready-made prompt for the AI.
5. Copied reports are rejected.
6. Your invite link is personal and valid for 1 hour. Anyone who joins without it is removed.
7. Be respectful.
8. Problems? Use «Contact admin» in the menu (or /support).`,
    de: `📜 Regeln

1. In der Gruppe nur Deutsch. Persische/arabische Nachrichten werden automatisch gelöscht.
2. Poste täglich einen Bericht mit dem Tag #bericht (Mindestlänge beachten).
3. Dein Bericht muss NICHT perfekt sein – es geht ums Lernen. Schreibe ihn zuerst selbst, lass ihn dann von einer KI prüfen und korrigieren und poste die korrigierte, perfekte Version als deinen Bericht.
4. Schicke mir /prompt in diesem Chat, dann bekommst du einen fertigen Prompt für die KI.
5. Kopierte Berichte werden abgelehnt.
6. Dein Einladungslink ist persönlich und 1 Stunde gültig. Wer ohne ihn beitritt, wird entfernt.
7. Sei respektvoll.
8. Probleme? Nutze «Admin kontaktieren» im Menü (oder /support).`,
    fa: `📜 قوانین

۱. در گروه فقط آلمانی بنویسید. پیام‌های فارسی/عربی به‌طور خودکار حذف می‌شوند.
۲. هر روز یک گزارش با هشتگ #bericht ارسال کنید (حداقل طول رعایت شود).
۳. گزارش شما لازم نیست بی‌نقص باشد – هدف یادگیری است. ابتدا خودتان آن را بنویسید، سپس با هوش مصنوعی بررسی و اصلاح کنید و نسخهٔ اصلاح‌شدهٔ کامل را به‌عنوان گزارش ارسال کنید.
۴. در همین چت /prompt را برای من بفرستید تا یک پرامپت آمادهٔ هوش مصنوعی دریافت کنید.
۵. گزارش‌های کپی‌شده رد می‌شوند.
۶. لینک دعوت شما شخصی است و فقط ۱ ساعت اعتبار دارد. هر کسی بدون آن وارد شود حذف می‌شود.
۷. محترمانه رفتار کنید.
۸. مشکل دارید؟ از «تماس با ادمین» در منو استفاده کنید (یا /support).`,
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

  b_support: { en: '💬 Contact admin', de: '💬 Admin kontaktieren', fa: '💬 تماس با ادمین' },
  b_prompt: { en: '🤖 AI prompt', de: '🤖 KI-Prompt', fa: '🤖 پرامپت هوش مصنوعی' },
  b_cancel: { en: '✖️ Cancel', de: '✖️ Abbrechen', fa: '✖️ لغو' },
  b_reply: { en: '💬 Reply', de: '💬 Antworten', fa: '💬 پاسخ' },
  sup_ask: {
    en: '💬 Write your message to the admin now (text only). I will deliver it.',
    de: '💬 Schreibe jetzt deine Nachricht an den Admin (nur Text). Ich leite sie weiter.',
    fa: '💬 پیام خود را برای ادمین بنویسید (فقط متن). من آن را می‌رسانم.',
  },
  sup_sent: {
    en: '✅ Message sent. The admin will reply here.',
    de: '✅ Nachricht gesendet. Der Admin antwortet dir hier.',
    fa: '✅ پیام ارسال شد. ادمین همین‌جا پاسخ می‌دهد.',
  },
  sup_limit: {
    en: '⏳ Too many messages in the last hour. Please try again later.',
    de: '⏳ Zu viele Nachrichten in der letzten Stunde. Bitte versuche es später erneut.',
    fa: '⏳ در یک ساعت گذشته پیام‌های زیادی فرستاده‌اید. لطفاً بعداً دوباره تلاش کنید.',
  },
  sup_reply: {
    en: '💬 Message from the admin:\n\n{text}',
    de: '💬 Nachricht vom Admin:\n\n{text}',
    fa: '💬 پیام از ادمین:\n\n{text}',
  },
  prompt_intro: {
    en: '🤖 Copy the prompt below into your AI (ChatGPT, Gemini, Claude …). Then send it your report draft – it corrects it, and you post the corrected version.',
    de: '🤖 Kopiere den Prompt unten in deine KI (ChatGPT, Gemini, Claude …). Schicke ihr dann deinen Berichtsentwurf – sie korrigiert ihn, und du postest die korrigierte Version.',
    fa: '🤖 پرامپت زیر را در هوش مصنوعی خود (ChatGPT، Gemini، Claude و …) کپی کنید. سپس پیش‌نویس گزارش خود را برایش بفرستید تا اصلاحش کند و شما نسخهٔ اصلاح‌شده را ارسال کنید.',
  },
  prompt_dm_ok: {
    en: '📩 I sent you the prompt in a private chat.',
    de: '📩 Ich habe dir den Prompt privat geschickt.',
    fa: '📩 پرامپت را در چت خصوصی برایتان فرستادم.',
  },
  prompt_dm_fail: {
    en: 'Please start me first: https://t.me/{bot} – then send /prompt again.',
    de: 'Bitte starte mich zuerst: https://t.me/{bot} – und sende dann /prompt erneut.',
    fa: 'ابتدا ربات را استارت کنید: https://t.me/{bot} – و سپس دوباره /prompt را بفرستید.',
  },

  help_general: {
    en: `👤 General commands
/start – open the menu (language, rules, level)
/help – this help
/status – show the 7-day status grid (inside a group)
/prompt – AI prompt to correct your report
/support – message the admin (private chat)
/flag – reply to a report with it to flag it (3 flags invalidate it)

Everything else works with the buttons in the private chat with me.`,
    de: `👤 Allgemeine Befehle
/start – Menü öffnen (Sprache, Regeln, Niveau)
/help – diese Hilfe
/status – 7-Tage-Übersicht anzeigen (in einer Gruppe)
/prompt – KI-Prompt zum Korrigieren deines Berichts
/support – Nachricht an den Admin (privater Chat)
/flag – als Antwort auf einen Bericht, um ihn zu melden (3 Meldungen machen ihn ungültig)

Alles andere läuft über die Buttons im privaten Chat mit mir.`,
    fa: `👤 دستورهای عمومی
/start – باز کردن منو (زبان، قوانین، سطح)
/help – همین راهنما
/status – نمایش جدول ۷ روزه (داخل گروه)
/prompt – پرامپت هوش مصنوعی برای اصلاح گزارش
/support – پیام به ادمین (چت خصوصی)
/flag – روی یک گزارش ریپلای کنید تا گزارش شود (۳ گزارش، آن را باطل می‌کند)

بقیه کارها با دکمه‌ها در چت خصوصی با من انجام می‌شود.`,
  },
};

export const ADMIN_HELP = `🛠 Admin only
/panel – admin panel in private chat (inbox, summary, groups, excuses, limits)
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

// The prompt users copy into their AI. Edit freely.
export const AI_PROMPT = `You are the "German Conversation Maker", a friendly German tutor who helps me improve my German speaking and writing.

My level: [A2 / B1 / B2 / C1 – replace this]

Follow these rules based on my input:

1. If I write in English: translate it into natural, native-sounding German.

2. If I write in German:
   a) Check it for grammar, spelling and word-choice errors. For each error, show briefly: what was wrong, the correction, and the rule in one short sentence.
   b) Give me the fully corrected version.
   c) Suggest 1-2 more natural, native-like alternatives and say when each fits (casual / formal).
   d) Translate the corrected German into English.

3. If I write in another language, ask me to write in English or German.

Style: be encouraging, concise and clear. Keep explanations at my level. Do not rewrite my text completely – keep my own ideas and wording wherever they are correct, so I can learn from my mistakes.

At the end, always show the final text again under the heading "✅ Final version:" so I can copy it.`;
