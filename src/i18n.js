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
2. Write your daily report in private chat: tap «Write report», send your draft, review the AI revision, confirm to post.
3. Your report does NOT have to be perfect – the point is to learn. Write it yourself first, then let the AI revise it into natural German.
4. Use /dictionary &lt;word&gt; to suggest vocabulary for quizzes (admin approval required).
5. Copied reports are rejected (checked against last 30 days).
6. Your invite link is personal and valid for 1 hour. Anyone who joins without it is removed.
7. Be respectful.
8. Problems? Open Help and choose «Contact admin» (or use /support).`,
    de: `📜 Regeln

1. In der Gruppe nur Deutsch. Persische/arabische Nachrichten werden automatisch gelöscht.
2. Schreibe deinen täglichen Bericht im privaten Chat: tippe auf „Bericht schreiben“, sende deinen Entwurf, prüfe die KI-Überarbeitung, bestätige zum Veröffentlichen.
3. Dein Bericht muss NICHT perfekt sein – es geht ums Lernen. Schreibe ihn zuerst selbst, lass ihn dann von der KI in natürliches Deutsch überarbeiten.
4. Nutze /dictionary &lt;Wort&gt; um Vokabeln für Quizze vorzuschlagen (Admin-Freigabe nötig).
5. Kopierte Berichte werden abgelehnt (Prüfung gegen letzte 30 Tage).
6. Dein Einladungslink ist persönlich und 1 Stunde gültig. Wer ohne ihn beitritt, wird entfernt.
7. Sei respektvoll.
8. Probleme? Öffne Help und wähle «Admin kontaktieren» (oder nutze /support).`,
    fa: `📜 قوانین

۱. در گروه فقط آلمانی بنویسید. پیام‌های فارسی/عربی به‌طور خودکار حذف می‌شوند.
۲. گزارش روزانه‌تان را در چت خصوصی بنویسید: روی «نوشتن گزارش» بزنید، پیش‌نویس بفرستید، بازنویسی هوش مصنوعی را ببینید، برای انتشار تأیید کنید.
۳. گزارش شما لازم نیست بی‌نقص باشد – هدف یادگیری است. ابتدا خودتان بنویسید، سپس به هوش مصنوعی بگذارید به آلمانی طبیعی بازنویسی کند.
۴. از /dictionary &lt;واژه&gt; برای پیشنهاد واژه برای کویزها استفاده کنید (تأیید ادمین لازم است).
۵. گزارش‌های کپی‌شده رد می‌شوند (بررسی در ۳۰ روز اخیر).
۶. لینک دعوت شما شخصی است و فقط ۱ ساعت اعتبار دارد. هر کسی بدون آن وارد شود حذف می‌شود.
۷. محترمانه رفتار کنید.
۸. مشکل دارید؟ وارد بخش Help شوید و «تماس با ادمین» را انتخاب کنید (یا /support).`,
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
  b_settings: { en: '⚙️ Settings', de: '⚙️ Einstellungen', fa: '⚙️ تنظیمات' },
  settings_title: { en: '⚙️ Settings', de: '⚙️ Einstellungen', fa: '⚙️ تنظیمات' },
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

  b_report: { en: '✍️ Write report', de: '✍️ Bericht schreiben', fa: '✍️ نوشتن گزارش' },
  b_theme: { en: '💡 Today’s theme', de: '💡 Heutiges Thema', fa: '💡 موضوع امروز' },

  // Channel join (v2.1)
  channel_join_title: {
    en: '📢 Join our announcements channel',
    de: '📢 Tritt unserem Ankündigungs-Kanal bei',
    fa: '📢 به کانال اطلاع‌رسانی ما بپیوندید'
  },
  channel_join_text: {
    en: 'Before using the bot, please join our channel to get updates, tips, and announcements.',
    de: 'Bevor du den Bot nutzt, trete bitte unserem Kanal bei, um Updates, Tipps und Ankündigungen zu erhalten.',
    fa: 'قبل از استفاده از ربات، لطفاً در کانال ما عضو شوید تا از آپدیت‌ها، نکات و اطلاعیه‌ها باخبر شوید.'
  },
  // Always bilingual so users can understand the mandatory channel step even
  // before their language preference is selected or when sharing screenshots.
  channel_join_bilingual: {
    en: '📢 Join our announcements channel\n\nBefore using the bot, please join our channel to receive updates, tips, and announcements.\n\n🇮🇷 برای استفاده از ربات، لطفاً ابتدا در کانال اطلاع‌رسانی عضو شوید تا از آخرین به‌روزرسانی‌ها، راهنماها و اطلاعیه‌ها باخبر شوید.',
    de: '📢 Join our announcements channel\n\nBefore using the bot, please join our channel to receive updates, tips, and announcements.\n\n🇮🇷 برای استفاده از ربات، لطفاً ابتدا در کانال اطلاع‌رسانی عضو شوید تا از آخرین به‌روزرسانی‌ها، راهنماها و اطلاعیه‌ها باخبر شوید.',
    fa: '📢 Join our announcements channel\n\nBefore using the bot, please join our channel to receive updates, tips, and announcements.\n\n🇮🇷 برای استفاده از ربات، لطفاً ابتدا در کانال اطلاع‌رسانی عضو شوید تا از آخرین به‌روزرسانی‌ها، راهنماها و اطلاعیه‌ها باخبر شوید.'
  },
  channel_not_joined_bilingual: {
    en: '❌ You have not joined the announcements channel yet. Please join first, then tap “I have joined, continue”.\n\n🇮🇷 هنوز عضو کانال اطلاع‌رسانی نشده‌اید. لطفاً ابتدا عضو شوید و سپس روی دکمه «عضو شدم، ادامه» بزنید.',
    de: '❌ You have not joined the announcements channel yet. Please join first, then tap “I have joined, continue”.\n\n🇮🇷 هنوز عضو کانال اطلاع‌رسانی نشده‌اید. لطفاً ابتدا عضو شوید و سپس روی دکمه «عضو شدم، ادامه» بزنید.',
    fa: '❌ You have not joined the announcements channel yet. Please join first, then tap “I have joined, continue”.\n\n🇮🇷 هنوز عضو کانال اطلاع‌رسانی نشده‌اید. لطفاً ابتدا عضو شوید و سپس روی دکمه «عضو شدم، ادامه» بزنید.'
  },
  b_join_channel: {
    en: '📢 Join Channel',
    de: '📢 Kanal beitreten',
    fa: '📢 عضویت در کانال'
  },
  b_confirm_channel: {
    en: '✅ I\'ve joined, continue',
    de: '✅ Ich bin beigetreten, weiter',
    fa: '✅ عضو شدم، ادامه'
  },
  channel_not_joined: {
    en: '❌ You haven\'t joined the channel yet. Please join first.',
    de: '❌ Du bist dem Kanal noch nicht beigetreten. Bitte tritt zuerst bei.',
    fa: '❌ شما هنوز در کانال عضو نشده‌اید. لطفاً اول عضو شوید.'
  },
  report_no_group: { en: 'Join a group before writing a report.', de: 'Tritt zuerst einer Gruppe bei, um einen Bericht zu schreiben.', fa: 'برای نوشتن گزارش ابتدا وارد یک گروه شوید.' },
  report_already: { en: 'ℹ️ You already have a report for today.', de: 'ℹ️ Du hast heute schon einen Bericht.', fa: 'ℹ️ گزارش امروز شما قبلاً ثبت شده است.' },
  report_ask: { en: '✍️ Send your report draft now (German, Persian, or English). I will revise it into natural German and show a preview. Nothing is posted without your confirmation.\n\nPrivacy note: your draft, AI revision and translation may be stored for admin review and service quality. Please do not include sensitive personal information.', de: '✍️ Schicke jetzt deinen Berichtsentwurf. Ich korrigiere ihn und zeige dir eine Vorschau. Ohne deine Bestätigung wird nichts veröffentlicht.\n\nDatenschutzhinweis: Dein Entwurf, die KI-Korrektur und die Übersetzung können zur Admin-Prüfung und Qualitätssicherung gespeichert werden. Bitte gib keine sensiblen persönlichen Daten ein.', fa: '✍️ پیش‌نویس گزارش خود را ارسال کنید. من آن را اصلاح می‌کنم و پیش‌نمایش می‌دهم. بدون تأیید شما چیزی منتشر نمی‌شود.\n\nنکته حریم خصوصی: متن اولیه، نسخه اصلاح‌شده هوش مصنوعی و ترجمه ممکن است برای بررسی ادمین و بهبود کیفیت ذخیره شوند. لطفاً اطلاعات شخصی و حساس وارد نکنید.' },
  report_working: { en: '🤖 Revising your report…', de: '🤖 Dein Bericht wird überarbeitet…', fa: '🤖 در حال اصلاح گزارش…' },
  report_revised_title: { en: '📝 Revised German report · tap the copy icon on the code block', de: '📝 Überarbeiteter deutscher Bericht · tippe auf das Kopiersymbol im Codeblock', fa: '📝 نسخه اصلاح‌شده آلمانی · برای کپی، روی آیکون کپیِ کادر متن بزنید' },
  report_copy_hint: { en: 'You can copy the whole report from this code block. The Revise button also reuses this version automatically.', de: 'Du kannst den ganzen Bericht über diesen Codeblock kopieren. „Überarbeiten“ verwendet diese Version automatisch weiter.', fa: 'می‌توانید کل گزارش را از همین کادر کپی کنید. دکمه «اصلاح دوباره» هم همین نسخه را خودکار استفاده می‌کند.' },
  report_translation_title: { en: '🌍 Translation in your selected language', de: '🌍 Übersetzung in deiner gewählten Sprache', fa: '🌍 ترجمه گزارش به زبان انتخابی شما' },
  report_translation_same: { en: 'The report is already in your selected language.', de: 'Der Bericht ist bereits auf Deutsch.', fa: 'گزارش به زبان آلمانی است و زبان انتخابی شما هم آلمانی است.' },
  report_translation_unavailable: { en: '⚠️ The translation could not be generated this time. You can still review the German revision.', de: '⚠️ Die Übersetzung konnte diesmal nicht erstellt werden. Du kannst trotzdem die deutsche Fassung prüfen.', fa: '⚠️ این بار ترجمه آماده نشد؛ با این حال می‌توانید نسخه آلمانی را بررسی کنید.' },
  report_translation_required: { en: 'The translation is required before posting so you can check that the revision preserves your meaning. Retry the translation below.', de: 'Vor dem Posten ist die Übersetzung erforderlich, damit du prüfen kannst, ob deine Bedeutung erhalten blieb.', fa: 'برای اینکه مطمئن شوید معنی متن تغییر نکرده، قبل از انتشار باید ترجمه آماده شود. از دکمه تلاش دوباره استفاده کنید.' },
  report_translation_working: { en: '🌍 Translating the revised report…', de: '🌍 Der überarbeitete Bericht wird übersetzt…', fa: '🌍 در حال ترجمه نسخه اصلاح‌شده…' },
  b_retry_translation: { en: '🔄 Retry translation', de: '🔄 Übersetzung erneut versuchen', fa: '🔄 تلاش دوباره برای ترجمه' },
  report_char_count: { en: '📏 Characters: original {original} → revised {length} · minimum {limit}', de: '📏 Zeichen: Original {original} → überarbeitet {length} · Minimum {limit}', fa: '📏 تعداد نویسه‌ها: متن اولیه {original} ← نسخه اصلاح‌شده {length} · حداقل موردنیاز {limit}' },
  b_report_too_short: { en: '✏️ Add more text', de: '✏️ Text ergänzen', fa: '✏️ تکمیل متن' },
  report_words_intro: { en: '📚 Your report is posted! Here are useful words and phrases from it. Choose what you want to add to the shared dictionary:', de: '📚 Dein Bericht wurde veröffentlicht! Hier sind nützliche Wörter und Ausdrücke daraus. Wähle aus, was ins gemeinsame Wörterbuch soll:', fa: '📚 گزارشت منتشر شد! چند واژه و عبارت کاربردی از داخل گزارش را پیدا کردم. هرکدام را دوست داری به واژه‌نامه مشترک اضافه شود انتخاب کن:' },
  report_words_no_ai: { en: 'I could not find automatic suggestions this time.', de: 'Diesmal konnte ich keine automatischen Vorschläge finden.', fa: 'این بار پیشنهاد خودکاری پیدا نکردم.' },
  report_words_instructions: { en: 'Tap the numbered buttons to select or deselect suggestions. Use “Write your own” to add German words or phrases exactly as they appear in your report. You can submit up to 5 items total.', de: 'Tippe auf die nummerierten Buttons, um Vorschläge auszuwählen oder abzuwählen. Mit „Eigene hinzufügen“ kannst du deutsche Wörter oder Wendungen ergänzen, die genau so in deinem Bericht stehen. Insgesamt höchstens 5 Einträge.', fa: 'برای انتخاب یا لغو انتخاب پیشنهادها روی دکمه‌های شماره‌دار بزن. با «نوشتن واژه دلخواه» می‌توانی واژه یا عبارت آلمانی را دقیقاً مطابق متن گزارش اضافه کنی. مجموع موارد حداکثر ۵ مورد است.' },
  report_words_custom_prompt: { en: 'Send one or more German words/phrases exactly as they appear in your report. Separate multiple entries with commas or new lines. They count toward the same 5-item limit.', de: 'Sende ein oder mehrere deutsche Wörter/Wendungen genau so, wie sie in deinem Bericht vorkommen. Trenne mehrere Einträge durch Kommas oder neue Zeilen. Sie zählen zum selben Limit von 5 Einträgen.', fa: 'یک یا چند واژه/عبارت آلمانی را دقیقاً همان‌طور که در گزارشت آمده بفرست. موارد متعدد را با ویرگول یا خط جدید جدا کن. این موارد هم جزو سقف ۵تایی هستند.' },
  report_words_invalid: { en: 'I could not understand that selection. Send valid item numbers or German phrases from your report.', de: 'Ich konnte die Auswahl nicht verstehen. Sende gültige Nummern oder deutsche Ausdrücke aus deinem Bericht.', fa: 'انتخاب را متوجه نشدم. لطفاً شماره‌های معتبر یا عبارت‌های آلمانی که داخل گزارشت هستند بفرست.' },
  report_words_must_be_in_report: { en: '“{phrase}” was not found in your posted report. Custom words must appear in the report exactly.', de: '„{phrase}“ wurde in deinem veröffentlichten Bericht nicht gefunden. Eigene Wörter müssen genau darin vorkommen.', fa: 'عبارت «{phrase}» در گزارش منتشرشده پیدا نشد. واژه یا عبارت دلخواه باید دقیقاً داخل گزارش باشد.' },
  report_words_max: { en: 'You can suggest up to 5 words or phrases per report. Please send no more than 5.', de: 'Du kannst pro Bericht höchstens 5 Wörter oder Ausdrücke vorschlagen.', fa: 'برای هر گزارش حداکثر ۵ واژه یا عبارت می‌توانی پیشنهاد بدهی.' },
  report_words_processing: { en: '🤖 Preparing the dictionary entries…', de: '🤖 Wörterbucheinträge werden vorbereitet…', fa: '🤖 در حال آماده‌سازی مدخل‌های واژه‌نامه…' },
  report_words_retry: { en: 'I could not prepare these entries. Please send your selection again.', de: 'Die Einträge konnten nicht vorbereitet werden. Bitte sende deine Auswahl erneut.', fa: 'آماده‌سازی واژه‌ها ناموفق بود. لطفاً انتخابت را دوباره بفرست.' },
  report_words_submitted: { en: '✅ Your word list has been sent to the admins in one grouped submission. Thanks!', de: '✅ Deine Wortliste wurde gesammelt an die Admins gesendet. Danke!', fa: '✅ فهرست واژه‌ها یک‌جا برای بررسی به ادمین ارسال شد. ممنون! 💚' },
  report_words_expired: { en: 'This word-selection request expired. You can suggest a word later with /dictionary.', de: 'Diese Wortauswahl ist abgelaufen. Du kannst später mit /dictionary ein Wort vorschlagen.', fa: 'مهلت انتخاب واژه‌ها تمام شد. بعداً هم می‌توانی با دستور /dictionary واژه پیشنهاد بدهی.' },
  report_words_skipped: { en: 'No problem — you can suggest words later with /dictionary.', de: 'Kein Problem — du kannst später mit /dictionary Wörter vorschlagen.', fa: 'اشکالی نداره؛ هر وقت خواستی می‌تونی با /dictionary واژه پیشنهاد بدی.' },
  b_skip_words: { en: 'Skip for now', de: 'Jetzt überspringen', fa: 'فعلاً رد می‌کنم' },
  report_preview: { en: '📝 Review the revised report above.\n\n💬 AI feedback: {feedback}\n{theme}{explanations}\n\nUse the buttons below when you are ready.', de: '📝 Prüfe den überarbeiteten Bericht oben.\n\n💬 KI-Feedback: {feedback}\n{theme}{explanations}\n\nNutze die Buttons, wenn du bereit bist.', fa: '📝 گزارش اصلاح‌شده را در پیام بالا بررسی کنید.\n\n💬 بازخورد هوش مصنوعی: {feedback}\n{theme}{explanations}\n\nاگر آماده‌اید، از دکمه‌های زیر استفاده کنید.' },
  report_no_feedback: { en: 'Looks good.', de: 'Sieht gut aus.', fa: 'خوب است.' },
  report_theme_yes: { en: '💡 Related to today’s theme: +10 points when posted.', de: '💡 Passend zum heutigen Thema: +10 Punkte beim Veröffentlichen.', fa: '💡 مرتبط با موضوع امروز: پس از انتشار +۱۰ امتیاز.' },
  report_theme_no: { en: '💡 No theme bonus. Your report can still be posted.', de: '💡 Kein Themenbonus. Der Bericht kann trotzdem veröffentlicht werden.', fa: '💡 بدون امتیاز موضوع. با این حال می‌توانید گزارش را منتشر کنید.' },
  b_confirm_report: { en: '✅ Confirm and post', de: '✅ Bestätigen und posten', fa: '✅ تأیید و انتشار' },
  b_revise_report: { en: '🔁 Revise with instructions', de: '🔁 Mit Anweisungen überarbeiten', fa: '🔁 اصلاح با راهنمایی' },
  b_edit_report: { en: '✏️ Replace draft', de: '✏️ Entwurf ersetzen', fa: '✏️ جایگزینی پیش‌نویس' },
  b_discard_report: { en: '🗑 Discard', de: '🗑 Verwerfen', fa: '🗑 حذف' },
  report_revise_ask: { en: 'What should the AI change? Send your instructions now.', de: 'Was soll die KI ändern? Schicke jetzt deine Anweisungen.', fa: 'هوش مصنوعی چه چیزی را تغییر دهد؟ راهنمایی خود را ارسال کنید.' },
  report_edit_ask: { en: 'Send your replacement draft. It will be checked by AI again.', de: 'Schicke deinen neuen Entwurf. Die KI prüft ihn erneut.', fa: 'پیش‌نویس جایگزین را ارسال کنید تا دوباره بررسی شود.' },
  report_discarded: { en: '🗑 Draft discarded.', de: '🗑 Entwurf verworfen.', fa: '🗑 پیش‌نویس حذف شد.' },
  report_expired: { en: '⌛ This draft expired. Please start a new report.', de: '⌛ Dieser Entwurf ist abgelaufen. Bitte beginne einen neuen Bericht.', fa: '⌛ این پیش‌نویس منقضی شد. لطفاً گزارش جدیدی شروع کنید.' },
  report_too_long: { en: 'Your draft is too long. Maximum: {max} characters.', de: 'Dein Entwurf ist zu lang. Maximum: {max} Zeichen.', fa: 'پیش‌نویس بسیار طولانی است. حداکثر: {max} نویسه.' },
  report_short: { en: '⚠️ This report is below the minimum: {length}/{limit} characters. Add at least {missing} more characters before posting.', de: '⚠️ Dieser Bericht ist zu kurz: {length}/{limit} Zeichen. Ergänze mindestens {missing} Zeichen vor dem Posten.', fa: '⚠️ گزارش هنوز به حداقل نرسیده: {length}/{limit} نویسه. برای انتشار حداقل {missing} نویسه دیگر اضافه کنید.' },
  report_copy: { en: '❌ This text matches an earlier report. Please replace the draft with your own new text.', de: '❌ Dieser Text entspricht einem früheren Bericht. Bitte ersetze ihn durch deinen eigenen neuen Text.', fa: '❌ این متن با گزارش قبلی یکسان است. لطفاً متن جدید خودتان را ارسال کنید.' },
  report_low_german: { 
    en: '⚠️ Your draft needs more German! For your level ({level}), at least {threshold}% German words are required. Current: {ratio}%. Try writing more in German or add German sentences.', 
    de: '⚠️ Dein Entwurf braucht mehr Deutsch! Für dein Level ({level}) sind mindestens {threshold}% deutsche Wörter erforderlich. Aktuell: {ratio}%. Versuche, mehr auf Deutsch zu schreiben oder füge deutsche Sätze hinzu.', 
    fa: '⚠️ پیش‌نویس شما بیشتر آلمانی نیاز دارد! برای سطح شما ({level})، حداقل {threshold}% کلمات آلمانی لازم است. فعلاً: {ratio}%. سعی کنید بیشتر به آلمانی بنویسید یا جملات آلمانی اضافه کنید.' 
  },
  report_sent: { en: '✅ Posted to {group}.{bonus}', de: '✅ In {group} veröffentlicht.{bonus}', fa: '✅ در {group} منتشر شد.{bonus}' },
  report_bonus: { en: ' 💡 +10 theme bonus points!', de: ' 💡 +10 Themen-Bonuspunkte!', fa: ' 💡 +۱۰ امتیاز موضوع!' },
  report_start_hint: { en: 'Use “Write report” in the private menu.', de: 'Nutze „Bericht schreiben“ im privaten Menü.', fa: 'از «نوشتن گزارش» در منوی خصوصی استفاده کنید.' },
  ai_unavailable: { en: '⚠️ AI is temporarily unavailable. Your draft was not posted. Please try again.', de: '⚠️ Die KI ist vorübergehend nicht erreichbar. Dein Entwurf wurde nicht veröffentlicht. Bitte versuche es erneut.', fa: '⚠️ هوش مصنوعی موقتاً در دسترس نیست. گزارش منتشر نشد. لطفاً دوباره تلاش کنید.' },
  theme_current: { en: '💡 Today’s theme: {theme}\n{prompt}\n\nRelated reports earn +10 bonus points.', de: '💡 Heutiges Thema: {theme}\n{prompt}\n\nPassende Berichte erhalten +10 Bonuspunkte.', fa: '💡 موضوع امروز: {theme}\n{prompt}\n\nگزارش‌های مرتبط +۱۰ امتیاز دریافت می‌کنند.' },
  theme_none: { en: 'Today’s theme has not been generated yet.', de: 'Das heutige Thema wurde noch nicht erstellt.', fa: 'موضوع امروز هنوز ساخته نشده است.' },
  quiz_question: { en: '📚 Daily vocabulary quiz\nWhat does “{word}” mean?', de: '📚 Tägliches Wortschatzquiz\nWas bedeutet „{word}“?', fa: '📚 آزمون واژگان روزانه\nمعنی «{word}» چیست؟' },
  quiz_correct: { en: '✅ Correct!', de: '✅ Richtig!', fa: '✅ درست است!' },
  quiz_wrong: { en: '❌ Not quite. Correct answer: {answer}\nYou can still post your report.', de: '❌ Nicht ganz. Richtige Antwort: {answer}\nDu kannst deinen Bericht trotzdem veröffentlichen.', fa: '❌ درست نبود. پاسخ صحیح: {answer}\nبا این حال می‌توانید گزارش خود را منتشر کنید.' },
  quiz_correct_short: { en: 'Correct!', de: 'Richtig!', fa: 'درست!' },
  quiz_wrong_short: { en: 'Not quite', de: 'Nicht ganz', fa: 'نادرست' },
  quiz_expired: { en: 'This question is no longer active.', de: 'Diese Frage ist nicht mehr aktiv.', fa: 'این پرسش دیگر فعال نیست.' },
  dictionary_usage: { en: 'Use /dictionary Haus, or reply to a message with /dictionary. Your word and AI translation may be stored for admin review.', de: 'Nutze /dictionary Haus oder antworte auf eine Nachricht mit /dictionary. Dein Wort und die KI-Übersetzung können zur Admin-Prüfung gespeichert werden.', fa: 'از /dictionary Haus استفاده کنید یا روی پیامی ریپلای کرده و /dictionary بنویسید. واژه و ترجمه هوش مصنوعی ممکن است برای بررسی ادمین ذخیره شوند.' },

  // FAQ/Support/AI (v2.1)
  b_faq: { en: '❓ FAQ', de: '❓ FAQ', fa: '❓ پرسش‌های متداول' },
  b_leave_queue: { en: '❌ Leave queue', de: '❌ Warteschlange verlassen', fa: '❌ خروج از صف' },
  b_resend: { en: '🔁 Send link again', de: '🔁 Link erneut senden', fa: '🔁 ارسال دوباره لینک' },
  b_cancel_invite: { en: '❌ Cancel link', de: '❌ Link verwerfen', fa: '❌ لغو لینک' },
  b_ai_support: { en: '🤖 AI Support', de: '🤖 KI-Support', fa: '🤖 پشتیبانی هوشمند' },
  faq_title: { en: '❓ Frequently Asked Questions', de: '❓ Häufige Fragen', fa: '❓ پرسش‌های متداول' },
  faq_empty: { en: 'No FAQ entries yet.', de: 'Noch keine FAQ-Einträge.', fa: 'هنوز پرسش‌های متداول ثبت نشده.' },
  channel_messages_title: { en: '📢 Latest Channel Updates', de: '📢 Neueste Kanal-Updates', fa: '📢 آخرین آپدیت‌های کانال' },
  channel_messages_empty: { en: 'No channel messages yet.', de: 'Noch keine Kanal-Nachrichten.', fa: 'هنوز پیامی در کانال ثبت نشده.' },
  ai_support_title: { en: '🤖 AI Support Chat', de: '🤖 KI-Support-Chat', fa: '🤖 چت پشتیبانی هوشمند' },
  ai_support_prompt: { en: 'Ask me anything about the bot, German learning, reports, quizzes, or themes! Questions and answers are saved for admin review and support improvements.', de: 'Frag mich alles über den Bot, Deutschlernen, Berichte, Quizze oder Themen! Fragen und Antworten werden für die Admin-Prüfung und zur Verbesserung des Supports gespeichert.', fa: 'هر سوالی درباره ربات، یادگیری آلمانی، گزارش‌ها، کویزها یا تم‌ها داری بپرس! پرسش‌ها و پاسخ‌ها برای بررسی ادمین و بهتر شدن پشتیبانی ذخیره می‌شوند.' },
  ai_support_error: { en: '⚠️ AI Support is temporarily unavailable. Please try again later or return to Help.', de: '⚠️ Der KI-Support ist vorübergehend nicht erreichbar. Bitte versuche es später erneut oder gehe zurück zu Hilfe.', fa: '⚠️ پشتیبانی هوشمند موقتاً در دسترس نیست. لطفاً بعداً دوباره تلاش کنید یا به بخش Help برگردید.' },
  ai_banned: { en: '🚫 AI Support is currently unavailable for this account. If you think this is a mistake, please check the Help section.', de: '🚫 Der KI-Support ist für dieses Konto derzeit nicht verfügbar. Wenn du einen Fehler vermutest, schau bitte im Hilfe-Bereich nach.', fa: '🚫 در حال حاضر دسترسی این حساب به پشتیبانی هوشمند فعال نیست. اگر فکر می‌کنید اشتباهی رخ داده، بخش راهنما را ببینید.' },
  ai_abuse_logged: { en: '⚠️ Your message was flagged and logged. Repeated violations will result in a ban.', de: '⚠️ Deine Nachricht wurde markiert und protokolliert. Wiederholte Verstöße führen zum Ausschluss.', fa: '⚠️ پیام شما علامت‌گذاری و ثبت شد. تکرار نقض قوانین منجر به بن شدن می‌شود.' },
  b_contact_admin: { en: '💬 Contact Admin Directly', de: '💬 Admin direkt kontaktieren', fa: '💬 تماس مستقیم با ادمین' },
  b_clear_chat: { en: '🗑 Clear Chat History', de: '🗑 Chat-Verlauf löschen', fa: '🗑 حذف تاریخچه چت' },

  // Rules editing (v2.1)
  b_edit_rules: { en: '✏️ Edit Rules', de: '✏️ Regeln bearbeiten', fa: '✏️ ویرایش قوانین' },
  b_reset_rules: { en: '🔄 Reset to Default', de: '🔄 Auf Standard zurücksetzen', fa: '🔄 بازنشانی پیش‌فرض' },
  rules_edit_title: { en: '✏️ Edit Rules', de: '✏️ Regeln bearbeiten', fa: '✏️ ویرایش قوانین' },
  rules_edit_prompt: { en: 'Enter new rules text for {lang}:', de: 'Neuen Regeltext für {lang} eingeben:', fa: 'متن قوانین جدید برای {lang} را وارد کنید:' },
  rules_edit_saved: { en: '✅ Rules updated for {lang}!', de: '✅ Regeln für {lang} aktualisiert!', fa: '✅ قوانین برای {lang} به‌روزرسانی شد!' },
  rules_reset_confirm: { en: 'Reset rules to default for all languages?', de: 'Regeln für alle Sprachen auf Standard zurücksetzen?', fa: 'قوانین برای همه زبان‌ها به پیش‌فرض بازنشانی شود؟' },
  rules_reset_done: { en: '✅ Rules reset to default.', de: '✅ Regeln auf Standard zurückgesetzt.', fa: '✅ قوانین به پیش‌فرض بازنشانی شد.' },
  rules_current: { en: 'Current rules ({lang}):', de: 'Aktuelle Regeln ({lang}):', fa: 'قوانین فعلی ({lang}):' },
  dictionary_too_long: { en: 'Please submit one word or a short expression (120 characters maximum).', de: 'Bitte nur ein Wort oder einen kurzen Ausdruck senden (maximal 120 Zeichen).', fa: 'لطفاً یک واژه یا عبارت کوتاه ارسال کنید (حداکثر ۱۲۰ نویسه).' },
  dictionary_working: { en: '🤖 Preparing translations for admin review…', de: '🤖 Übersetzungen für die Admin-Prüfung werden vorbereitet…', fa: '🤖 در حال آماده‌سازی ترجمه‌ها برای بررسی ادمین…' },
  dictionary_sent: { en: '✅ Sent to the admins for approval.', de: '✅ Zur Genehmigung an die Admins gesendet.', fa: '✅ برای تأیید به ادمین‌ها ارسال شد.' },

  // Translation commands (v2.1)
  translate_usage: { en: 'Reply to a message with /translate, or send /translate followed by a word or phrase.', de: 'Antworte mit /translate auf eine Nachricht oder schreibe /translate gefolgt von einem Wort oder Ausdruck.', fa: 'برای ترجمه، روی پیام موردنظر ریپلای کنید و /translate را بفرستید؛ یا بنویسید /translate واژه یا عبارت.' },
  translate_no_text: { en: 'The replied message has no text to translate.', de: 'Die beantwortete Nachricht hat keinen Text zum Übersetzen.', fa: 'پیام ریپلای‌شده متنی برای ترجمه ندارد.' },
  translate_group_only: { en: 'Use /translate in a group: reply to a message or add a word/phrase after the command.', de: 'Verwende /translate in einer Gruppe: antworte auf eine Nachricht oder füge ein Wort/einen Ausdruck hinzu.', fa: 'دستور /translate را در گروه استفاده کنید: روی یک پیام ریپلای کنید یا بعد از دستور یک واژه/عبارت بنویسید.' },
  translate_too_long: { en: 'Please translate a message or phrase up to 3,000 characters.', de: 'Bitte übersetze eine Nachricht oder einen Ausdruck mit maximal 3.000 Zeichen.', fa: 'لطفاً پیام یا عبارتی حداکثر تا ۳۰۰۰ نویسه برای ترجمه ارسال کنید.' },
  translate_privacy_notice: {
    en: '🔒 Before your first translation: the text you submit or reply to, and the generated translation, may be processed by the bot’s configured AI provider and stored with your Telegram name and ID for admin review and service quality. Admins can access these records in the chatbot log export. Please do not submit sensitive personal information. Send /translate again to continue.',
    de: '🔒 Vor deiner ersten Übersetzung: Der Text, den du sendest oder auf den du antwortest, sowie die erzeugte Übersetzung können vom konfigurierten KI-Anbieter verarbeitet und zusammen mit deinem Telegram-Namen und deiner ID zur Admin-Prüfung und Qualitätssicherung gespeichert werden. Admins können diese Einträge im Chatbot-Logexport einsehen. Bitte sende keine sensiblen personenbezogenen Daten. Sende /translate erneut, um fortzufahren.',
    fa: '🔒 پیش از اولین ترجمه: متنی که ارسال می‌کنید یا به آن ریپلای می‌کنید و ترجمه تولیدشده ممکن است توسط سرویس هوش مصنوعی تنظیم‌شده برای ربات پردازش و همراه نام و شناسه تلگرام شما برای بررسی ادمین و بهبود کیفیت ذخیره شود. ادمین‌ها می‌توانند این موارد را در خروجی گزارش گفتگوها ببینند. لطفاً اطلاعات شخصی و حساس ارسال نکنید. برای ادامه، دستور /translate را دوباره بفرستید.'
  },
  translate_already: { en: 'Already translated to {lang}:\n\n{translation}', de: 'Bereits in {lang} übersetzt:\n\n{translation}', fa: 'قبلاً به {lang} ترجمه شده:\n\n{translation}' },
  translate_rate_limit_minute: { en: 'Rate limit: max 10 translations per minute. Please wait.', de: 'Ratenlimit: max. 10 Übersetzungen pro Minute. Bitte warten.', fa: 'محدودیت نرخ: حداکثر ۱۰ ترجمه در دقیقه. لطفاً صبر کنید.' },
  translate_rate_limit_hour: { en: 'Group rate limit: max 50 translations per hour. Please wait.', de: 'Gruppen-Ratenlimit: max. 50 Übersetzungen pro Stunde. Bitte warten.', fa: 'محدودیت نرخ گروه: حداکثر ۵۰ ترجمه در ساعت. لطفاً صبر کنید.' },
  translate_rate_limit_day: { en: 'Daily limit: max 200 translations per day. Please wait.', de: 'Tageslimit: max. 200 Übersetzungen pro Tag. Bitte warten.', fa: 'محدودیت روزانه: حداکثر ۲۰۰ ترجمه در روز. لطفاً صبر کنید.' },
  translate_working: { en: 'Translating to {lang}...', de: 'Übersetze nach {lang}...', fa: 'در حال ترجمه به {lang}...' },
  translate_result: { en: 'Translation to {lang}:\n\n{translation}', de: 'Übersetzung nach {lang}:\n\n{translation}', fa: 'ترجمه به {lang}:\n\n{translation}' },
  translate_failed: { en: 'Translation failed. Please try again later.', de: 'Übersetzung fehlgeschlagen. Bitte später erneut versuchen.', fa: 'ترجمه ناموفق بود. لطفاً بعداً دوباره تلاش کنید.' },

  // Vocabulary admin (v2.1)
  b_vocab_admin: { en: '📚 Vocabulary Suggestions', de: '📚 Wortschatz-Vorschläge', fa: '📚 پیشنهادات واژگان' },
  vocab_pending_title: { en: '📚 Pending Vocabulary Suggestions', de: '📚 Ausstehende Wortschatz-Vorschläge', fa: '📚 پیشنهادات واژگان در انتظار' },
  vocab_approved_title: { en: '✅ Approved Vocabulary', de: '✅ Genehmigter Wortschatz', fa: '✅ واژگان تأیید شده' },
  vocab_level_a2: { en: 'A2 / Exclusive', de: 'A2 / Exklusiv', fa: 'A2 / اختصاصی' },
  vocab_level_b1: { en: 'B1', de: 'B1', fa: 'B1' },
  vocab_level_b2c1: { en: 'B2 / C1', de: 'B2 / C1', fa: 'B2 / C1' },
  vocab_empty: { en: 'No pending suggestions.', de: 'Keine ausstehenden Vorschläge.', fa: 'پیشنهاد در انتظار نیست.' },
  vocab_word: { en: '🇩🇪 German', de: '🇩🇪 Deutsch', fa: '🇩🇪 آلمانی' },
  vocab_meaning_fa: { en: '🇮🇷 Persian', de: '🇮🇷 Persisch', fa: '🇮🇷 فارسی' },
  vocab_meaning_en: { en: '🇬🇧 English', de: '🇬🇧 Englisch', fa: '🇬🇧 انگلیسی' },
  vocab_meaning_de: { en: '🇩🇪 German Def.', de: '🇩🇪 Deutsche Def.', fa: '🇩🇪 تعریف آلمانی' },
  vocab_context: { en: '📝 Context', de: '📝 Kontext', fa: '📝 متن' },
  vocab_user: { en: '👤 User', de: '👤 Nutzer', fa: '👤 کاربر' },
  b_approve: { en: '✅ Approve', de: '✅ Genehmigen', fa: '✅ تأیید' },
  b_reject: { en: '❌ Reject', de: '❌ Ablehnen', fa: '❌ رد' },
  vocab_approved: { en: '✅ Approved! Added to dictionary.', de: '✅ Genehmigt! Zum Wörterbuch hinzugefügt.', fa: '✅ تأیید شد! به واژه‌نامه اضافه شد.' },
  vocab_rejected: { en: '❌ Rejected.', de: '❌ Abgelehnt.', fa: '❌ رد شد.' },
  b_view_approved: { en: '📖 View Approved', de: '📖 Genehmigte ansehen', fa: '📖 مشاهده تأییدشده‌ها' },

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
It must meet the minimum length and not be a copy of an earlier report (checked against last 30 days). Reports are now submitted via private chat «Write report» button.

4. Does my report have to be perfect?
No. Write it yourself in private chat, the AI revises it into natural German, you review and confirm to post.

5. Can I change my level?
Yes, once a week: menu → «Change level».

6. Why was I removed from the group?
Too many missed report days in a month (default 5) or joining without your own link. After a missed-days removal you can request a seat again after 7 days.

7. What is an excused day?
The admin can excuse a day (e.g. illness). It doesn't count as missed and keeps your streak.

8. How do I leave the queue?
Menu → «Queue position» → «Leave queue».

9. How do I suggest vocabulary for quizzes?
Use /dictionary &lt;word&gt; or reply to a message with /dictionary. Admins approve/reject suggestions.

10. I have another problem.
Menu → «Contact admin» (or /support).`,
    de: `❓ FAQ

1. Wie komme ich in eine Gruppe?
Menü → «Niveau wählen». Ist ein Platz frei, bekommst du einen persönlichen Link (1 Stunde gültig). Sonst kommst du in die Warteschlange.

2. Mein Link funktioniert nicht / ist abgelaufen.
Jeder Link gilt nur einmal, nur für dich und 1 Stunde. Fordere im Menü einen neuen an.

3. Warum wurde mein Bericht abgelehnt?
Er muss die Mindestlänge erfüllen und darf keine Kopie eines früheren Berichts sein (Prüfung gegen letzte 30 Tage). Berichte werden jetzt über den privaten Chat-Button „Bericht schreiben“ eingereicht.

4. Muss mein Bericht perfekt sein?
Nein. Schreibe ihn im privaten Chat, die KI überarbeitet ihn zu natürlichem Deutsch, du prüfst und bestätigst zum Veröffentlichen.

5. Kann ich mein Niveau wechseln?
Ja, einmal pro Woche: Menü → «Niveau wechseln».

6. Warum wurde ich aus der Gruppe entfernt?
Zu viele verpasste Berichtstage in einem Monat (Standard 5) oder Beitritt ohne eigenen Link. Nach einer Entfernung wegen verpasster Tage kannst du nach 7 Tagen erneut einen Platz anfragen.

7. Was ist ein entschuldigter Tag?
Der Admin kann einen Tag entschuldigen (z. B. Krankheit). Er zählt nicht als verpasst und erhält deine Serie.

8. Wie verlasse ich die Warteschlange?
Menü → «Warteposition» → «Warteschlange verlassen».

9. Wie schlage ich Vokabeln für Quizze vor?
Nutze /dictionary &lt;Wort&gt; oder antworte auf eine Nachricht mit /dictionary. Admins genehmigen/lehnen ab.

10. Ich habe ein anderes Problem.
Menü → «Admin kontaktieren» (oder /support).`,
    fa: `❓ پرسش‌های متداول

۱. چطور وارد گروه شوم؟
منو ← «انتخاب سطح». اگر جایی خالی باشد یک لینک شخصی می‌گیرید (۱ ساعت اعتبار). در غیر این صورت وارد صف می‌شوید.

۲. لینک من کار نمی‌کند / منقضی شده.
هر لینک فقط یک‌بار، فقط برای خودتان و ۱ ساعت معتبر است. از منو لینک جدید بگیرید.

۳. چرا گزارشم رد شد؟
گزارش باید حداقل طول را داشته باشد و کپی گزارش قبلی نباشد (بررسی در ۳۰ روز اخیر). گزارش‌ها اکنون از طریق دکمه «نوشتن گزارش» در چت خصوصی ارسال می‌شوند.

۴. آیا گزارشم باید بی‌نقص باشد؟
نه. خودتان در چت خصوصی بنویسید، هوش مصنوعی آن را به آلمانی طبیعی بازنویسی می‌کند، شما بررسی و برای انتشار تأیید می‌کنید.

۵. می‌توانم سطحم را عوض کنم؟
بله، هفته‌ای یک بار: منو ← «تغییر سطح».

۶. چرا از گروه حذف شدم؟
به‌خاطر نداشتن گزارش در روزهای زیاد یک ماه (پیش‌فرض ۵ روز) یا ورود بدون لینک شخصی. بعد از حذف به‌خاطر گزارش‌نداشتن، ۷ روز بعد می‌توانید دوباره درخواست دهید.

۷. روز معذور چیست؟
ادمین می‌تواند یک روز را معذور کند (مثلاً بیماری). غیبت حساب نمی‌شود و رکورد شما حفظ می‌شود.

۸. چطور از صف خارج شوم؟
منو ← «جایگاه در صف» ← «خروج از صف».

۹. چطور واژه برای کویزها پیشنهاد دهم؟
از /dictionary &lt;واژه&gt; استفاده کنید یا روی پیامی ریپلای کرده و /dictionary بنویسید. ادمین‌ها پیشنهادها را تأیید/رد می‌کنند.

۱۰. مشکل دیگری دارم.
منو ← «تماس با ادمین» (یا /support).`,
  },

  help_general: {
    en: `👤 General commands
/start – open the menu (language, rules, level)
/help – this help
/rules – show the rules again
/faq – frequently asked questions
/report – start writing a report (private chat)
/dictionary – suggest a word for vocabulary quizzes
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
/report – Bericht schreiben (privater Chat)
/dictionary – Wort für Vokabelquiz vorschlagen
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
/report – نوشتن گزارش (چت خصوصی)
/dictionary – واژه برای کویز واژگان پیشنهاد دادن
/support – پیام به ادمین (چت خصوصی)
/status – نمایش جدول ۷ روزه (داخل گروه)
/flag – روی یک گزارش ریپلای کنید تا گزارش شود (۳ گزارش، آن را باطل می‌کند)
/id – نمایش شناسهٔ تلگرام شما

بقیه کارها با دکمه‌ها در چت خصوصی با من انجام می‌شود. بزرگ یا کوچک بودن حروف دستورها مهم نیست.`,
  },

  help_menu_prompt: {
    en: 'Choose what you need help with:',
    de: 'Wobei brauchst du Hilfe?',
    fa: 'برای دریافت راهنمایی، یکی از بخش‌های زیر را انتخاب کنید:',
  },
  b_help_guide: {
    en: '📖 Help guide',
    de: '📖 Hilfe',
    fa: '📖 راهنمای استفاده',
  },
  deployment_update: {
    en: '🎉 The bot has been updated to {version}!\n\nTo apply the latest changes in your private chat, please send /start to the bot.',
    de: '🎉 Der Bot wurde auf {version} aktualisiert!\n\nDamit die Änderungen im privaten Chat übernommen werden, sende bitte /start an den Bot.',
    fa: '🎉 ربات به نسخه {version} به‌روزرسانی شد!\n\nبرای فعال شدن تغییرات جدید در گفت‌وگوی خصوصی، لطفاً دستور /start را برای ربات بفرستید.',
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

// Get rules with custom rules override (needs DB access, so use getRulesAsync in private.js)
export function getDefaultRules(lang) {
  const entry = S.rules;
  return entry[lang] ?? entry.en;
}

export function helpText(lang) {
  return t(lang, 'help_general') + '\n\n' + ADMIN_HELP;
}
