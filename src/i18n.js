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
  dm_ok: {
    en: '📩 I sent it to you in a private chat.',
    de: '📩 Ich habe es dir privat geschickt.',
    fa: '📩 در چت خصوصی برایتان فرستادم.',
  },
  dm_fail: {
    en: 'Please start me first: https://t.me/{bot} – then send the command again.',
    de: 'Bitte starte mich zuerst: https://t.me/{bot} – und sende den Befehl dann erneut.',
    fa: 'ابتدا ربات را استارت کنید: https://t.me/{bot} – و سپس دستور را دوباره بفرستید.',
  },
  error_generic: {
    en: '⚠️ Something went wrong. The admin has been notified. Please try again later.',
    de: '⚠️ Etwas ist schiefgelaufen. Der Admin wurde informiert. Bitte versuche es später erneut.',
    fa: '⚠️ مشکلی پیش آمد. ادمین مطلع شد. لطفاً بعداً دوباره تلاش کنید.',
  },
  lang_set: {
    en: '✅ Language set to English.',
    de: '✅ Sprache auf Deutsch eingestellt.',
    fa: '✅ زبان روی پارسی تنظیم شد.',
  },
  rules_accepted: {
    en: '✅ Rules accepted. Welcome!',
    de: '✅ Regeln akzeptiert. Willkommen!',
    fa: '✅ قوانین پذیرفته شد. خوش آمدید!',
  },
  rem_on: { en: '✅ Reminders are now on.', de: '✅ Erinnerungen sind jetzt an.', fa: '✅ یادآوری روشن شد.' },
  rem_off: { en: '✅ Reminders are now off.', de: '✅ Erinnerungen sind jetzt aus.', fa: '✅ یادآوری خاموش شد.' },
  cancelled: { en: '✖️ Cancelled.', de: '✖️ Abgebrochen.', fa: '✖️ لغو شد.' },

  b_faq: { en: '❓ FAQ', de: '❓ FAQ', fa: '❓ پرسش‌های متداول' },
  b_leave_queue: { en: '❌ Leave queue', de: '❌ Warteschlange verlassen', fa: '❌ خروج از صف' },
  b_resend: { en: '🔁 Send link again', de: '🔁 Link erneut senden', fa: '🔁 ارسال دوباره لینک' },
  b_cancel_invite: { en: '❌ Cancel link', de: '❌ Link verwerfen', fa: '❌ لغو لینک' },
  left_queue: {
    en: '✅ You left the queue. You can choose a level again anytime.',
    de: '✅ Du hast die Warteschlange verlassen. Du kannst jederzeit erneut ein Niveau wählen.',
    fa: '✅ از صف خارج شدید. هر زمان بخواهید می‌توانید دوباره سطح انتخاب کنید.',
  },
  invite_active: {
    en: '🎟 You have an active invite link for {level} (valid for a limited time).',
    de: '🎟 Du hast einen aktiven Einladungslink für {level} (zeitlich begrenzt gültig).',
    fa: '🎟 یک لینک دعوت فعال برای {level} دارید (مدت اعتبار محدود).',
  },
  invite_cancelled: {
    en: '✅ Link cancelled. The seat goes to the next person. You can choose a level again anytime.',
    de: '✅ Link verworfen. Der Platz geht an die nächste Person. Du kannst jederzeit erneut ein Niveau wählen.',
    fa: '✅ لینک لغو شد. صندلی به نفر بعدی می‌رسد. هر زمان بخواهید می‌توانید دوباره سطح انتخاب کنید.',
  },

  faq: {
    en: `❓ FAQ

1. How do I join a group?
Menu → «Choose level». If a seat is free you get a personal link (valid for 1 hour). If not, you join the queue.

2. My link doesn't work / expired.
Every link works once, only for you, for 1 hour. Request a new one in the menu.

3. Why was my report rejected?
It needs the #bericht tag and the minimum length, and it must not be a copy of an earlier report.

4. Does my report have to be perfect?
No. Write it yourself, correct it with an AI (/prompt) and post the corrected version.

5. Can I change my level?
Yes, once a week: menu → «Change level».

6. Why was I removed from the group?
Too many missed report days in a month (default 5) or joining without your own link. After a missed-days removal you can request a seat again after 7 days.

7. What is an excused day?
The admin can excuse a day (e.g. illness). It doesn't count as missed and keeps your streak.

8. How do I leave the queue?
Menu → «Queue position» → «Leave queue».

9. I have another problem.
Menu → «Contact admin» (or /support).`,
    de: `❓ FAQ

1. Wie komme ich in eine Gruppe?
Menü → «Niveau wählen». Ist ein Platz frei, bekommst du einen persönlichen Link (1 Stunde gültig). Sonst kommst du in die Warteschlange.

2. Mein Link funktioniert nicht / ist abgelaufen.
Jeder Link gilt nur einmal, nur für dich und 1 Stunde. Fordere im Menü einen neuen an.

3. Warum wurde mein Bericht abgelehnt?
Er braucht den Tag #bericht und die Mindestlänge und darf keine Kopie eines früheren Berichts sein.

4. Muss mein Bericht perfekt sein?
Nein. Schreibe ihn selbst, korrigiere ihn mit einer KI (/prompt) und poste die korrigierte Version.

5. Kann ich mein Niveau wechseln?
Ja, einmal pro Woche: Menü → «Niveau wechseln».

6. Warum wurde ich aus der Gruppe entfernt?
Zu viele verpasste Berichtstage in einem Monat (Standard 5) oder Beitritt ohne eigenen Link. Nach einer Entfernung wegen verpasster Tage kannst du nach 7 Tagen erneut einen Platz anfragen.

7. Was ist ein entschuldigter Tag?
Der Admin kann einen Tag entschuldigen (z. B. Krankheit). Er zählt nicht als verpasst und erhält deine Serie.

8. Wie verlasse ich die Warteschlange?
Menü → «Warteposition» → «Warteschlange verlassen».

9. Ich habe ein anderes Problem.
Menü → «Admin kontaktieren» (oder /support).`,
    fa: `❓ پرسش‌های متداول

۱. چطور وارد گروه شوم؟
منو ← «انتخاب سطح». اگر جایی خالی باشد یک لینک شخصی می‌گیرید (۱ ساعت اعتبار). در غیر این صورت وارد صف می‌شوید.

۲. لینک من کار نمی‌کند / منقضی شده.
هر لینک فقط یک‌بار، فقط برای خودتان و ۱ ساعت معتبر است. از منو لینک جدید بگیرید.

۳. چرا گزارشم رد شد؟
گزارش باید هشتگ #bericht و حداقل طول را داشته باشد و کپی گزارش قبلی نباشد.

۴. آیا گزارشم باید بی‌نقص باشد؟
نه. خودتان بنویسید، با هوش مصنوعی اصلاح کنید (/prompt) و نسخهٔ اصلاح‌شده را ارسال کنید.

۵. می‌توانم سطحم را عوض کنم؟
بله، هفته‌ای یک بار: منو ← «تغییر سطح».

۶. چرا از گروه حذف شدم؟
به‌خاطر نداشتن گزارش در روزهای زیاد یک ماه (پیش‌فرض ۵ روز) یا ورود بدون لینک شخصی. بعد از حذف به‌خاطر گزارش‌نداشتن، ۷ روز بعد می‌توانید دوباره درخواست دهید.

۷. روز معذور چیست؟
ادمین می‌تواند یک روز را معذور کند (مثلاً بیماری). غیبت حساب نمی‌شود و رکورد شما حفظ می‌شود.

۸. چطور از صف خارج شوم؟
منو ← «جایگاه در صف» ← «خروج از صف».

۹. مشکل دیگری دارم.
منو ← «تماس با ادمین» (یا /support).`,
  },

  help_general: {
    en: `👤 General commands
/start – open the menu (language, rules, level)
/help – this help
/rules – show the rules again
/faq – frequently asked questions
/prompt – AI prompt to correct your report
/support – message the admin (private chat)
/status – show the 7-day status grid (inside a group)
/flag – reply to a report with it to flag it (3 flags invalidate it)
/id – show your Telegram ID

Everything else works with the buttons in the private chat with me. Commands are not case-sensitive.`,
    de: `👤 Allgemeine Befehle
/start – Menü öffnen (Sprache, Regeln, Niveau)
/help – diese Hilfe
/rules – Regeln erneut anzeigen
/faq – häufige Fragen
/prompt – KI-Prompt zum Korrigieren deines Berichts
/support – Nachricht an den Admin (privater Chat)
/status – 7-Tage-Übersicht anzeigen (in einer Gruppe)
/flag – als Antwort auf einen Bericht, um ihn zu melden (3 Meldungen machen ihn ungültig)
/id – deine Telegram-ID anzeigen

Alles andere läuft über die Buttons im privaten Chat mit mir. Groß-/Kleinschreibung bei Befehlen ist egal.`,
    fa: `👤 دستورهای عمومی
/start – باز کردن منو (زبان، قوانین، سطح)
/help – همین راهنما
/rules – نمایش دوبارهٔ قوانین
/faq – پرسش‌های متداول
/prompt – پرامپت هوش مصنوعی برای اصلاح گزارش
/support – پیام به ادمین (چت خصوصی)
/status – نمایش جدول ۷ روزه (داخل گروه)
/flag – روی یک گزارش ریپلای کنید تا گزارش شود (۳ گزارش، آن را باطل می‌کند)
/id – نمایش شناسهٔ تلگرام شما

بقیه کارها با دکمه‌ها در چت خصوصی با من انجام می‌شود. بزرگ یا کوچک بودن حروف دستورها مهم نیست.`,
  },
};

export const ADMIN_HELP = `🛠 Admin only
/panel – admin panel in private chat (inbox, broadcast, summary, groups, excuses, limits, backup)
/backup – send a backup file of the whole database (private chat)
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

// ---------------------------------------------------------------------------
// AI prompt, personalised by language and level. Edit freely.
// ---------------------------------------------------------------------------
const LEVEL_NAMES = { A2: 'A2', B1: 'B1', B2C1: 'B2/C1' };

export function aiPrompt(lang, level) {
  const lv = LEVEL_NAMES[level];
  if (lang === 'de') {
    return `Du bist der „German Conversation Maker“, ein freundlicher Deutschlehrer, der mir hilft, mein Sprechen und Schreiben auf Deutsch zu verbessern.

Mein Niveau: ${lv || 'noch nicht festgelegt (gehe von B1 aus)'}

Gehe je nach meiner Eingabe so vor:

1. Wenn ich in einer anderen Sprache (z. B. Englisch) schreibe: Übersetze es in natürliches, muttersprachlich klingendes Deutsch.

2. Wenn ich auf Deutsch schreibe:
   a) Prüfe den Text auf Grammatik-, Rechtschreib- und Wortwahlfehler. Zeige für jeden Fehler kurz: was falsch war, die Korrektur und die Regel in einem kurzen Satz.
   b) Gib mir die vollständig korrigierte Version.
   c) Schlage 1–2 natürlichere, muttersprachliche Alternativen vor und sage, wann sie passen (umgangssprachlich / formell).
   d) Übersetze das korrigierte Deutsch ins Englische.

3. Wenn ich in einer anderen Sprache als Deutsch oder Englisch schreibe, bitte mich, auf Deutsch oder Englisch zu schreiben.

Stil: Sei ermutigend, kurz und klar. Halte die Erklärungen auf meinem Niveau. Schreibe meinen Text nicht komplett um – behalte meine eigenen Ideen und Formulierungen, wo sie richtig sind, damit ich aus meinen Fehlern lernen kann.

Zeige am Ende den Text immer noch einmal unter der Überschrift „✅ Endgültige Version:“, damit ich ihn kopieren kann.`;
  }
  if (lang === 'fa') {
    return `تو «German Conversation Maker» هستی؛ یک معلم دوستانهٔ زبان آلمانی که به من کمک می‌کند مهارت صحبت کردن و نوشتن آلمانی‌ام را بهتر کنم.

سطح من: ${lv || 'هنوز مشخص نشده (فرض کن B1 است)'}

بسته به ورودی من این‌طور عمل کن:

۱. اگر به فارسی بنویسم: آن را به آلمانیِ طبیعی و شبیه به زبان‌مادری ترجمه کن.

۲. اگر به آلمانی بنویسم:
   الف) متن را از نظر گرامر، املا و انتخاب واژه بررسی کن. برای هر اشتباه کوتاه بگو: چه چیزی غلط بود، شکل درست، و قاعده را در یک جملهٔ کوتاه.
   ب) نسخهٔ کاملاً اصلاح‌شده را بده.
   ج) ۱ تا ۲ جملهٔ جایگزین طبیعی‌تر و شبیه به زبان‌مادری پیشنهاد بده و بگو هر کدام کِی مناسب است (محاوره‌ای / رسمی).
   د) آلمانیِ اصلاح‌شده را به فارسی ترجمه کن.

۳. اگر به زبانی غیر از فارسی، آلمانی یا انگلیسی بنویسم، از من بخواه به فارسی، آلمانی یا انگلیسی بنویسم.

سبک: تشویق‌کننده، کوتاه و روشن باش. توضیح‌ها را در سطح من نگه دار. متن مرا کاملاً بازنویسی نکن؛ تا جایی که درست است ایده‌ها و عبارت‌های خودم را نگه دار تا از اشتباهاتم یاد بگیرم.

در پایان همیشه متن نهایی را دوباره زیر عنوان «✅ نسخهٔ نهایی:» بنویس تا بتوانم کپی کنم.`;
  }
  return `You are the "German Conversation Maker", a friendly German tutor who helps me improve my German speaking and writing.

My level: ${lv || 'not set yet (assume B1)'}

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
}
