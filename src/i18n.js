// All user-facing texts for the private chat (fa / en / de).
// Admin texts are English only.

export const LANGS = { fa: 'پارسی', en: 'English', de: 'Deutsch' };

const S = {
  level_unavailable: { en: 'This level is unavailable. Your current membership is unchanged.', de: 'Diese Stufe ist nicht verfügbar. Deine Mitgliedschaft bleibt bestehen.', fa: 'این سطح در دسترس نیست. عضویت فعلی شما تغییری نکرده است.' },
  level_pending: { en: 'Cancel the current queue entry or invitation before requesting another level.', de: 'Beende zuerst deine Warteliste oder storniere deine Einladung.', fa: 'ابتدا از صف فعلی خارج شوید یا دعوت فعلی را لغو کنید.' },
  pick_lang: {
    en: '🌐 Please choose your language\nلطفاً زبان خود را انتخاب کنید\nBitte wähle deine Sprache',
    de: '🌐 Please choose your language\nلطفاً زبان خود را انتخاب کنید\nBitte wähle deine Sprache',
    fa: '🌐 Please choose your language\nلطفاً زبان خود را انتخاب کنید\nBitte wähle deine Sprache',
  },

  // ---- EDIT YOUR RULES HERE ----
  rules: {
    en: `📜 Rules

1. Please write in German in group chats. Persian/Arabic-script messages are automatically deleted.
2. Submit your daily report in the private bot chat: tap «Write report», send your draft, review the AI revision, and confirm only when you are happy with it.
3. Your report does not have to be perfect. Write it yourself first; the AI helps improve the German. You are responsible for checking that the revised text still means what you intended.
4. Use /dictionary <word> or reply to a message with /dictionary to suggest vocabulary. Suggestions are saved in the dictionary database and require admin approval before they can appear in quizzes.
5. Reports are checked for copied text against reports from the previous 30 days in the same group.
6. In standard learning groups, join only with your personal invite link (one use, valid for 1 hour). Exclusive groups are managed separately by their admins.
7. In standard groups, the default monthly missed-report limit is 5 days. An admin can excuse a day (for example, illness); an excused day does not count as missed. Exclusive groups are exempt from automatic missed-day removal.
8. Be respectful to other learners and admins.
9. For help, open Help → Contact Admin or use /support.`,
    de: `📜 Regeln

1. Bitte schreibe in Gruppenchats auf Deutsch. Nachrichten mit persischer/arabischer Schrift werden automatisch gelöscht.
2. Reiche deinen Tagesbericht im privaten Bot-Chat ein: Tippe auf „Bericht schreiben“, sende deinen Entwurf, prüfe die KI-Überarbeitung und bestätige erst, wenn du zufrieden bist.
3. Dein Bericht muss nicht perfekt sein. Schreibe ihn zuerst selbst; die KI hilft dir, dein Deutsch zu verbessern. Prüfe, ob der überarbeitete Text weiterhin das ausdrückt, was du sagen wolltest.
4. Nutze /dictionary <Wort> oder antworte auf eine Nachricht mit /dictionary, um Vokabeln vorzuschlagen. Vorschläge müssen von einem Admin freigegeben werden, bevor sie in Quizzen erscheinen.
5. Berichte werden innerhalb derselben Gruppe mit Berichten der letzten 30 Tage auf kopierte Texte geprüft.
6. In regulären Lerngruppen darfst du nur mit deinem persönlichen Einladungslink beitreten (einmalig verwendbar, 1 Stunde gültig). Exklusive Gruppen werden separat von ihren Admins verwaltet.
7. In regulären Gruppen beträgt das standardmäßige Limit für fehlende Berichte 5 Tage pro Monat. Ein Admin kann einen Tag entschuldigen (zum Beispiel bei Krankheit); entschuldigte Tage zählen nicht als Fehlzeit. Exklusive Gruppen sind von der automatischen Entfernung wegen fehlender Berichte ausgenommen.
8. Sei respektvoll gegenüber anderen Lernenden und Admins.
9. Bei Fragen: Öffne Hilfe → Admin kontaktieren oder nutze /support.`,
    fa: `📜 قوانین

۱. لطفاً در گروه‌ها به آلمانی بنویسید. پیام‌هایی که با خط فارسی/عربی نوشته شوند به‌طور خودکار حذف می‌شوند.
۲. گزارش روزانه را در گفت‌وگوی خصوصی ربات ارسال کنید: روی «نوشتن گزارش» بزنید، پیش‌نویس را بفرستید، بازنویسی هوش مصنوعی را بررسی کنید و فقط در صورت تأیید آن را منتشر کنید.
۳. گزارش شما لازم نیست بی‌نقص باشد. ابتدا خودتان بنویسید؛ هوش مصنوعی به بهتر شدن آلمانی شما کمک می‌کند. حتماً بررسی کنید که متن بازنویسی‌شده هنوز همان منظور شما را منتقل می‌کند.
۴. برای پیشنهاد واژه از /dictionary <واژه> استفاده کنید یا روی پیام موردنظر ریپلای کرده و /dictionary بفرستید. پیشنهادها پیش از ورود به کویز باید توسط ادمین تأیید شوند.
۵. متن گزارش‌ها در همان گروه با گزارش‌های ۳۰ روز گذشته از نظر کپی بودن بررسی می‌شود.
۶. در گروه‌های آموزشی عادی فقط با لینک دعوت شخصی خود وارد شوید (یک‌بار مصرف و دارای اعتبار ۱ ساعت). گروه‌های اختصاصی جداگانه توسط ادمین‌های خود مدیریت می‌شوند.
۷. در گروه‌های عادی، سقف پیش‌فرض روزهای بدون گزارش ۵ روز در ماه است. ادمین می‌تواند یک روز را معذور کند (مثلاً به دلیل بیماری)؛ روز معذور غیبت محسوب نمی‌شود. گروه‌های اختصاصی از حذف خودکار به دلیل نداشتن گزارش معاف هستند.
۸. با سایر زبان‌آموزان و ادمین‌ها محترمانه رفتار کنید.
۹. برای دریافت کمک، وارد Help ← تماس با ادمین شوید یا از /support استفاده کنید.`,
  },
  rules_btn: {
    en: '✅ I have read the document, continue',
    de: '✅ Ich habe das Dokument gelesen, weiter',
    fa: '✅ سند را خواندم، ادامه می‌دهم',
  },

  gemini_notice: {
    en: 'Type your draft for standard review. Optional Gemini review is for one fictional exercise only. Google may use inputs and outputs for training and human review. Tap only if you are 18+, in a supported country outside the EEA, UK and Switzerland, and your draft contains no personal, confidential or sensitive details. Standard review takes over if needed.',
    de: 'Schreib deinen Text für die normale Korrektur. Optional kannst du Gemini für einen erfundenen Text wählen. Google kann Ein- und Ausgaben zum Training und zur Prüfung durch Menschen nutzen. Nur ab 18 in einem unterstützten Land außerhalb des EWR, der Schweiz und des Vereinigten Königreichs. Keine persönlichen, vertraulichen oder sensiblen Daten. Bei Bedarf übernimmt die normale Korrektur.',
    fa: 'برای بررسی عادی، متن را بنویسید. انتخاب Gemini فقط برای یک تمرین خیالی است. گوگل ممکن است ورودی و خروجی را برای آموزش و بازبینی انسانی استفاده کند. فقط اگر حداقل ۱۸ سال دارید، در کشور مجاز خارج از منطقهٔ اقتصادی اروپا، بریتانیا و سوئیس هستید و متن شما هیچ اطلاعات شخصی، محرمانه یا حساسی ندارد، تأیید کنید. در صورت نیاز بررسی عادی انجام می‌شود.',
  },
  gemini_regions: {en:'Check eligible countries',de:'Länderliste prüfen',fa:'بررسی کشورهای مجاز'},
  gemini_choose: {en:'I confirm · Use Gemini once',de:'Ich bestätige · Gemini einmal nutzen',fa:'تأیید می‌کنم · یک بار با Gemini'},
  gemini_active: {en:'Gemini selected for one fictional draft. Cancel to reset.',de:'Gemini für einen fiktiven Text gewählt. Abbrechen setzt die Auswahl zurück.',fa:'Gemini برای یک متن خیالی انتخاب شد. برای بازنشانی، لغو را بزنید.'},
  rules_pdf_intro: {
    en: '📜 Read the attached rules before accepting. AI requests may go to Groq, Cloudflare or OpenRouter. If you choose Gemini for a fictional draft, Google may use the text and response for training and human review. Keep personal, sensitive and confidential information out. Pressing the button accepts the rules. Gemini requires a separate choice.',
    de: '📜 Lies die beigefügten Regeln, bevor du zustimmst. KI-Anfragen können an Groq, Cloudflare oder OpenRouter gehen. Wenn du Gemini für einen fiktiven Text wählst, kann Google Text und Antwort für Training und menschliche Prüfungen nutzen. Keine persönlichen, sensiblen oder vertraulichen Daten. Die Zustimmung zu den Regeln aktiviert Gemini nicht.',
    fa: '📜 پیش از پذیرش، قوانین پیوست را بخوانید. درخواست‌ها ممکن است به Groq، Cloudflare یا OpenRouter فرستاده شوند. اگر برای یک تمرین خیالی Gemini را انتخاب کنید، گوگل ممکن است متن و پاسخ را برای آموزش و بازبینی انسانی استفاده کند. اطلاعات شخصی، حساس یا محرمانه نفرستید. پذیرش قوانین به‌تنهایی Gemini را فعال نمی‌کند.',
  },
  rules_pdf_caption: {
    en: 'Strenger Lehrer — Community & Data Rules.',
    de: 'Strenger Lehrer — Regeln und Daten.',
    fa: 'قوانین جامعه و سیاست داده‌های Strenger Lehrer.',
  },
  rules_summary: {
    en: '📜 Download the rules in your language below. Optional Gemini review of a fictional draft can involve Google training and human review. Never send personal or sensitive details.',
    de: '📜 Lade die Regeln in deiner Übersetzungssprache herunter. Bei freiwilliger Gemini-Nutzung für fiktive Texte kann Google Inhalte zum Training und für menschliche Prüfungen verwenden. Keine persönlichen oder sensiblen Daten.',
    fa: '📜 قوانین را به زبان انتخابی خود دریافت کنید. اگر برای متن خیالی Gemini را انتخاب کنید، گوگل ممکن است آن را برای آموزش و بازبینی انسانی استفاده کند. اطلاعات شخصی یا حساس نفرستید.',
  },
  b_rules_pdf: { en: '📄 Download rules PDF', de: '📄 Regel-PDF herunterladen', fa: '📄 دریافت فایل PDF قوانین' },
  b_withdraw_consent: { en: '⚠️ Withdraw consent', de: '⚠️ Einwilligung widerrufen', fa: '⚠️ انصراف از رضایت' },
  b_continue: { en: 'Continue', de: 'Weiter', fa: 'ادامه' },
  rules_pdf_send_failed: { en: 'I could not send the rules PDF. Please try /start again.', de: 'Das Regel-PDF konnte nicht gesendet werden. Bitte versuche /start erneut.', fa: 'ارسال فایل PDF قوانین ناموفق بود. لطفاً دوباره دستور /start را بفرستید.' },
  withdraw_warning: {
    en: `⚠️ <b>Before you continue, please understand the consequences.</b>

• Your bot access will be disabled.
• You will be removed from all learning groups and active queues/invitations will be cancelled.
• You will lose access to your activity history and learning features.
• No new activity records will be collected after withdrawal is processed.
• Records collected before withdrawal will NOT be automatically deleted. They may remain for up to two years from their original creation date; an administrator may delete them earlier.

This action cannot be undone by you. Only an administrator may decide whether to restore access. If you still want to withdraw, continue to the typed confirmation.`,
    de: `⚠️ <b>Bitte lies die Folgen, bevor du fortfährst.</b>

• Dein Bot-Zugang wird deaktiviert.
• Du wirst aus allen Lerngruppen entfernt; aktive Warteschlangen und Einladungen werden aufgehoben.
• Du verlierst den Zugriff auf deinen Aktivitätsverlauf und die Lernfunktionen.
• Nach der Verarbeitung des Widerrufs werden keine neuen Aktivitätsdaten erfasst.
• Vor dem Widerruf erfasste Daten werden NICHT automatisch gelöscht. Sie können bis zu zwei Jahre ab ihrem ursprünglichen Erstellungsdatum gespeichert bleiben; ein Administrator kann sie früher löschen.

Du kannst diese Aktion nicht selbst rückgängig machen. Nur ein Administrator kann entscheiden, ob der Zugang wiederhergestellt wird. Wenn du weiterhin widerrufen möchtest, fahre mit der Bestätigung per Texteingabe fort.`,
    fa: `⚠️ <b>پیش از ادامه، پیامدهای این تصمیم را با دقت بخوانید.</b>

• دسترسی شما به ربات غیرفعال می‌شود.
• از تمام گروه‌های آموزشی حذف می‌شوید و صف‌ها و دعوت‌نامه‌های فعال شما لغو می‌شوند.
• دسترسی به سابقه فعالیت‌ها و قابلیت‌های آموزشی را از دست می‌دهید.
• پس از ثبت انصراف، سابقه فعالیت جدیدی از شما جمع‌آوری نمی‌شود.
• اطلاعاتی که پیش از انصراف جمع‌آوری شده‌اند به‌طور خودکار پاک نمی‌شوند. این اطلاعات ممکن است تا دو سال از تاریخ ایجادشان باقی بمانند؛ مدیر می‌تواند آن‌ها را زودتر حذف کند.

شما نمی‌توانید این اقدام را شخصاً برگردانید. فقط مدیر می‌تواند درباره بازگرداندن دسترسی تصمیم بگیرد. اگر همچنان قصد انصراف دارید، برای تأیید نهایی ادامه دهید.`,
  },
  withdraw_type_prompt: {
    en: `To avoid accidental withdrawal, type this exact sentence in a message:

<code>I CONFIRM THAT I WANT TO WITHDRAW MY CONSENT AND UNDERSTAND ALL THE CONSEQUENCES.</code>

Your access will be disabled only after the sentence matches exactly.`,
    de: `Um einen versehentlichen Widerruf zu vermeiden, schreibe genau diesen Satz als Nachricht:

<code>ICH BESTÄTIGE, DASS ICH MEINE EINWILLIGUNG WIDERRUFEN MÖCHTE UND ALLE FOLGEN VERSTEHE.</code>

Dein Zugang wird erst deaktiviert, wenn der Satz exakt übereinstimmt.`,
    fa: `برای جلوگیری از انصراف تصادفی، دقیقاً جمله زیر را به‌صورت پیام تایپ کنید:

<code>تأیید می‌کنم که می‌خواهم رضایتم را پس بگیرم و تمام پیامدهای آن را درک کرده‌ام.</code>

دسترسی شما فقط پس از تطبیق دقیق جمله غیرفعال می‌شود.`,
  },
  withdraw_success: {
    en: 'Your withdrawal has been recorded. Your bot access is now disabled and you have been removed from the learning groups. Previously collected records remain subject to the stated retention period.',
    de: 'Dein Widerruf wurde gespeichert. Dein Bot-Zugang ist deaktiviert und du wurdest aus den Lerngruppen entfernt. Bereits erfasste Daten unterliegen weiterhin der angegebenen Aufbewahrungsfrist.',
    fa: 'انصراف شما ثبت شد. دسترسی شما به ربات غیرفعال و از گروه‌های آموزشی حذف شدید. اطلاعاتی که قبلاً جمع‌آوری شده‌اند همچنان تابع مدت نگهداری اعلام‌شده هستند.',
  },
  withdraw_cancelled: {
    en: 'Withdrawal cancelled. Your access has not changed.',
    de: 'Widerruf abgebrochen. Dein Zugang bleibt unverändert.',
    fa: 'فرایند انصراف لغو شد. دسترسی شما تغییری نکرده است.',
  },
  consent_withdrawn_blocked: {
    en: 'Your consent was withdrawn and your access to Strenger Lehrer is disabled. Contact an administrator if you believe this was a mistake.',
    de: 'Du hast deine Einwilligung widerrufen; dein Zugang zu Strenger Lehrer ist deaktiviert. Wende dich an einen Administrator, wenn dies ein Fehler war.',
    fa: 'رضایت شما پس گرفته شده و دسترسی شما به Strenger Lehrer غیرفعال است. اگر فکر می‌کنید اشتباهی رخ داده، با مدیر تماس بگیرید.',
  },
  bot_access_banned: {
    en: 'Your access to Strenger Lehrer has been disabled by an administrator.',
    de: 'Dein Zugang zu Strenger Lehrer wurde von einem Administrator gesperrt.',
    fa: 'دسترسی شما به Strenger Lehrer توسط مدیر مسدود شده است.',
  },
  onboarding_required: { en: 'Please send /start in a private chat with the bot to choose your language, read the rules PDF and accept the conditions before using this feature.', de: 'Bitte sende /start in einem privaten Chat mit dem Bot, um deine Sprache zu wählen, das Regel-PDF zu lesen und die Bedingungen zu akzeptieren.', fa: 'لطفاً در گفت‌وگوی خصوصی با ربات دستور /start را بفرستید تا زبان خود را انتخاب کنید، فایل قوانین را بخوانید و پیش از استفاده از این قابلیت شرایط را بپذیرید.' },
  b_open_bot: { en: 'Open bot', de: 'Bot öffnen', fa: 'باز کردن ربات' },

  menu: { en: '🏠 Main menu', de: '🏠 Hauptmenü', fa: '🏠 منوی اصلی' },
  b_level: { en: '🎓 Choose level', de: '🎓 Niveau wählen', fa: '🎓 انتخاب سطح' },
  b_change: { en: '🔄 Change level', de: '🔄 Niveau wechseln', fa: '🔄 تغییر سطح' },
  b_queue: { en: '⏳ Queue position', de: '⏳ Warteposition', fa: '⏳ جایگاه در صف' },
  b_streak: { en: '🔥 My streak', de: '🔥 Meine Serie', fa: '🔥 رکورد من' },
  b_lb: { en: '🏆 Leaderboard', de: '🏆 Rangliste', fa: '🏆 جدول رتبه‌بندی' },
  b_rem: { en: '⏰ Reminders: {state}', de: '⏰ Erinnerungen: {state}', fa: '⏰ یادآوری: {state}' },
  b_lang: { en: '🌐 Language', de: '🌐 Sprache', fa: '🌐 زبان' },
  b_translation_language: { en: '🌍 Translation: {language}', de: '🌍 Übersetzung: {language}', fa: '🌍 زبان ترجمه: {language}' },
  translation_language_prompt: {en:'Choose a language for the rules and translations. The interface stays in German.',de:'Die Oberfläche bleibt auf Deutsch. In welcher Sprache möchtest du die Regeln und Übersetzungen erhalten?',fa:'زبان قوانین و ترجمه‌ها را انتخاب کنید. زبان رابط کاربری آلمانی می‌ماند.'},
  translation_language_required: { en: 'Please open the bot in private chat and choose Persian or English as your translation language in Settings.', de: 'Bitte öffne den Bot im privaten Chat und wähle unter Einstellungen Persisch oder Englisch als Übersetzungssprache.', fa: 'لطفاً در گفت‌وگوی خصوصی ربات، از بخش تنظیمات زبان ترجمه را روی فارسی یا انگلیسی قرار دهید.' },
  translation_language_saved: { en: '✅ Translation language saved.', de: '✅ Übersetzungssprache gespeichert.', fa: '✅ زبان ترجمه ذخیره شد.' },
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
  group_banned: { en: '🚫 You are banned from every group at this level. An admin must unban you before you can request a new invite.', de: '🚫 Du bist aus allen Gruppen dieses Niveaus gesperrt. Ein Admin muss dich entsperren, bevor du erneut eine Einladung anfordern kannst.', fa: '🚫 شما از تمام گروه‌های این سطح مسدود شده‌اید. برای دریافت لینک جدید، ابتدا ادمین باید شما را از مسدودی خارج کند.' },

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
  report_ask: { en: '✍️ Send your report draft now (German, Persian, or English). I will revise it into natural German and show a preview. Nothing is posted without your confirmation.', de: '✍️ Schicke jetzt deinen Berichtsentwurf. Ich korrigiere ihn und zeige dir eine Vorschau. Ohne deine Bestätigung wird nichts veröffentlicht.', fa: '✍️ پیش‌نویس گزارش خود را ارسال کنید. من آن را اصلاح می‌کنم و پیش‌نمایش می‌دهم. بدون تأیید شما چیزی منتشر نمی‌شود.' },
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
  report_words_instructions: { en: 'Tap the numbered buttons to select or deselect suggestions. Use “Write your own” to add German words or phrases exactly as they appear in your report. You can submit up to 10 items total.', de: 'Tippe auf die nummerierten Buttons, um Vorschläge auszuwählen oder abzuwählen. Mit „Eigene hinzufügen“ kannst du deutsche Wörter oder Wendungen ergänzen, die genau so in deinem Bericht stehen. Insgesamt höchstens 10 Einträge.', fa: 'برای انتخاب یا لغو انتخاب پیشنهادها روی دکمه‌های شماره‌دار بزن. با «نوشتن واژه دلخواه» می‌توانی واژه یا عبارت آلمانی را دقیقاً مطابق متن گزارش اضافه کنی. مجموع موارد حداکثر ۱۰ مورد است.' },
  report_words_custom_prompt: { en: 'Send one or more German words/phrases exactly as they appear in your report. Separate multiple entries with commas or new lines. They count toward the same 10-item limit.', de: 'Sende ein oder mehrere deutsche Wörter/Wendungen genau so, wie sie in deinem Bericht vorkommen. Trenne mehrere Einträge durch Kommas oder neue Zeilen. Sie zählen zum selben Limit von 10 Einträgen.', fa: 'یک یا چند واژه/عبارت آلمانی را دقیقاً همان‌طور که در گزارشت آمده بفرست. موارد متعدد را با ویرگول یا خط جدید جدا کن. این موارد هم جزو سقف ۱۰تایی هستند.' },
  report_words_invalid: { en: 'I could not understand that selection. Send valid item numbers or German phrases from your report.', de: 'Ich konnte die Auswahl nicht verstehen. Sende gültige Nummern oder deutsche Ausdrücke aus deinem Bericht.', fa: 'انتخاب را متوجه نشدم. لطفاً شماره‌های معتبر یا عبارت‌های آلمانی که داخل گزارشت هستند بفرست.' },
  report_words_must_be_in_report: { en: '“{phrase}” was not found in your posted report. Custom words must appear in the report exactly.', de: '„{phrase}“ wurde in deinem veröffentlichten Bericht nicht gefunden. Eigene Wörter müssen genau darin vorkommen.', fa: 'عبارت «{phrase}» در گزارش منتشرشده پیدا نشد. واژه یا عبارت دلخواه باید دقیقاً داخل گزارش باشد.' },
  report_words_max: { en: 'You can suggest up to 10 words or phrases per report. Please send no more than 10.', de: 'Du kannst pro Bericht höchstens 10 Wörter oder Ausdrücke vorschlagen.', fa: 'برای هر گزارش حداکثر ۱۰ واژه یا عبارت می‌توانی پیشنهاد بدهی.' },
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
  dictionary_usage: { en: 'Use /dictionary Haus, or reply to a message with /dictionary.', de: 'Nutze /dictionary Haus oder antworte auf eine Nachricht mit /dictionary.', fa: 'از /dictionary Haus استفاده کنید یا روی پیامی ریپلای کرده و /dictionary بنویسید.' },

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
  ai_support_prompt: { en: 'Ask me anything about the bot, German learning, reports, quizzes, or themes!', de: 'Frag mich alles über den Bot, Deutschlernen, Berichte, Quizze oder Themen!', fa: 'هر سوالی درباره ربات، یادگیری آلمانی، گزارش‌ها، کویزها یا موضوعات داری بپرس!' },
  ai_support_error: { en: '⚠️ AI Support is temporarily unavailable. Please try again later or return to Help.', de: '⚠️ Der KI-Support ist vorübergehend nicht erreichbar. Bitte versuche es später erneut oder gehe zurück zu Hilfe.', fa: '⚠️ پشتیبانی هوشمند موقتاً در دسترس نیست. لطفاً بعداً دوباره تلاش کنید یا به بخش Help برگردید.' },
  ai_support_log_failed: { en: 'I could not securely save this question and answer, so I have not sent the answer. Please try again in a moment.', de: 'Ich konnte diese Frage und Antwort nicht sicher speichern und habe die Antwort deshalb nicht gesendet. Bitte versuche es gleich noch einmal.', fa: 'نتوانستم سؤال و پاسخ را با اطمینان در پایگاه داده ذخیره کنم؛ بنابراین پاسخ را ارسال نکردم. لطفاً کمی بعد دوباره تلاش کنید.' },
  ai_banned: { en: '🚫 AI Support is currently unavailable for this account. If you think this is a mistake, please check the Help section.', de: '🚫 Der KI-Support ist für dieses Konto derzeit nicht verfügbar. Wenn du einen Fehler vermutest, schau bitte im Hilfe-Bereich nach.', fa: '🚫 در حال حاضر دسترسی این حساب به پشتیبانی هوشمند فعال نیست. اگر فکر می‌کنید اشتباهی رخ داده، بخش راهنما را ببینید.' },
  ai_abuse_logged: { en: '⚠️ Your message was flagged and logged. Repeated violations will result in a ban.', de: '⚠️ Deine Nachricht wurde markiert und protokolliert. Wiederholte Verstöße führen zum Ausschluss.', fa: '⚠️ پیام شما علامت‌گذاری و ثبت شد. تکرار نقض قوانین منجر به بن شدن می‌شود.' },
  b_contact_admin: { en: '💬 Contact Admin Directly', de: '💬 Admin direkt kontaktieren', fa: '💬 تماس مستقیم با ادمین' },
  b_clear_chat: { en: '🗑 Reset chat context', de: '🗑 Chat-Kontext zurücksetzen', fa: '🗑 بازنشانی زمینه گفت‌وگو' },
  ai_chat_cleared: { en: '✅ Recent AI chat context was reset.', de: '✅ Der aktuelle KI-Chat-Kontext wurde zurückgesetzt.', fa: '✅ زمینه گفت‌وگوی اخیر هوش مصنوعی بازنشانی شد.' },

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

  dictionary_entry: {
    en: `📚 <b>Dictionary entry</b>

🇩🇪 Original: <b>{word}</b>
🇮🇷 Persian: {fa}
🇬🇧 English: {en}

✅ This entry has also been submitted for admin approval.`,
    de: `📚 <b>Wörterbucheintrag</b>

🇩🇪 Original: <b>{word}</b>
🇮🇷 Persisch: {fa}
🇬🇧 Englisch: {en}

✅ Der Eintrag wurde außerdem zur Admin-Freigabe eingereicht.`,
    fa: `📚 <b>مدخل واژه‌نامه</b>

🇩🇪 واژه اصلی: <b>{word}</b>
🇮🇷 ترجمه فارسی: {fa}
🇬🇧 ترجمه انگلیسی: {en}

✅ این واژه برای تأیید مدیر نیز ارسال شد.`,
  },
  comprehension_button: { en: '📝 Answer questions', de: '📝 Fragen beantworten', fa: '📝 پاسخ به پرسش‌ها' },
  comprehension_group_intro: {
    en: '📖 <b>Reading comprehension</b>\nAnswer the three questions about this report before midnight (Tehran time). Questions are shown one by one in the private bot chat.',
    de: '📖 <b>Leseverständnis</b>\nBeantworte die drei Fragen zum Bericht.',
    fa: '📖 <b>درک مطلب</b>\nتا نیمه‌شب به وقت تهران به سه پرسش درباره این گزارش پاسخ بدهید. پرسش‌ها یکی‌یکی در گفت‌وگوی خصوصی ربات نمایش داده می‌شوند.',
  },
  comprehension_answer_prompt: {
    en: '✍️ Type your answer below. A short answer is enough.',
    de: '✍️ Schreibe deine Antwort als Nachricht. Eine kurze Antwort reicht.',
    fa: '✍️ پاسخ خود را به‌صورت پیام تایپ کنید. یک پاسخ کوتاه کافی است.',
  },
  comprehension_check_failed: {
    en: 'I could not check that answer just now. Please send it again.',
    de: 'Ich konnte die Antwort gerade nicht prüfen. Bitte sende sie noch einmal.',
    fa: 'در حال حاضر نتوانستم پاسخ را بررسی کنم. لطفاً دوباره آن را بفرستید.',
  },
  comprehension_cancelled: {
    en: 'Quiz paused. You can reopen it from the group button before midnight.',
    de: 'Quiz pausiert. Du kannst es vor Mitternacht über die Gruppenschaltfläche erneut öffnen.',
    fa: 'آزمون متوقف شد. تا پیش از نیمه‌شب می‌توانید دوباره از دکمه گروه وارد شوید.',
  },
  comprehension_closed: { en: 'This report quiz is closed. Answers were accepted only until midnight Tehran time.', de: 'Dieses Lesequiz ist geschlossen. Antworten waren nur bis Mitternacht (Teheraner Zeit) möglich.', fa: 'این آزمون بسته شده است. پاسخ‌ها فقط تا نیمه‌شب به وقت تهران پذیرفته می‌شدند.' },
  comprehension_already_done: { en: 'You have already completed this quiz.', de: 'Du hast dieses Quiz bereits abgeschlossen.', fa: 'شما قبلاً به این آزمون پاسخ داده‌اید.' },
  comprehension_open_private: { en: 'Open the bot in a private chat to answer the questions one by one.', de: 'Öffne den Bot im privaten Chat, um die Fragen nacheinander zu beantworten.', fa: 'برای پاسخ دادن به پرسش‌ها به‌ترتیب، ربات را در گفت‌وگوی خصوصی باز کنید.' },
  comprehension_correct: { en: '✅ Correct!', de: '✅ Richtig!', fa: '✅ درست است!' },
  comprehension_wrong: { en: '❌ Not quite. Correct answer: {answer}', de: '❌ Leider falsch. Richtige Antwort: {answer}', fa: '❌ پاسخ درست نیست. پاسخ صحیح: {answer}' },
  comprehension_complete: { en: 'You answered {correct}/3 questions correctly. Thanks for taking part!', de: 'Du hast {correct}/3 Fragen richtig beantwortet. Danke fürs Mitmachen!', fa: 'شما به {correct} سؤال از ۳ سؤال درست پاسخ دادید. ممنون از شرکت شما!' },
  comprehension_question_title: { en: '📖 Reading comprehension · Question {n}/3', de: '📖 Leseverständnis · Frage {n}/3', fa: '📖 درک مطلب · پرسش {n}/۳' },
  comprehension_score_heading: {
    en: '🏆 <b>Leaderboard</b>',
    de: '🏆 <b>Ergebnisse</b>',
    fa: '🏆 <b>جدول امتیازات</b>',
  },

  // Translation commands (v2.1)
  translate_usage: { en: 'Reply to a message with /translate, or send /translate followed by a word or phrase.', de: 'Antworte mit /translate auf eine Nachricht oder schreibe /translate gefolgt von einem Wort oder Ausdruck.', fa: 'برای ترجمه، روی پیام موردنظر ریپلای کنید و /translate را بفرستید؛ یا بنویسید /translate واژه یا عبارت.' },
  translate_no_text: { en: 'The replied message has no text to translate.', de: 'Die beantwortete Nachricht hat keinen Text zum Übersetzen.', fa: 'پیام ریپلای‌شده متنی برای ترجمه ندارد.' },
  translate_group_only: { en: 'Use /translate in a group: reply to a message or add a word/phrase after the command.', de: 'Verwende /translate in einer Gruppe: antworte auf eine Nachricht oder füge ein Wort/einen Ausdruck hinzu.', fa: 'دستور /translate را در گروه استفاده کنید: روی یک پیام ریپلای کنید یا بعد از دستور یک واژه/عبارت بنویسید.' },
  translate_too_long: { en: 'Please translate a message or phrase up to 3,000 characters.', de: 'Bitte übersetze eine Nachricht oder einen Ausdruck mit maximal 3.000 Zeichen.', fa: 'لطفاً پیام یا عبارتی حداکثر تا ۳۰۰۰ نویسه برای ترجمه ارسال کنید.' },
  translate_rate_limit_minute: { en: 'Rate limit: max 10 translations per minute. Please wait.', de: 'Ratenlimit: max. 10 Übersetzungen pro Minute. Bitte warten.', fa: 'محدودیت نرخ: حداکثر ۱۰ ترجمه در دقیقه. لطفاً صبر کنید.' },
  translate_rate_limit_hour: { en: 'Group rate limit: max 50 translations per hour. Please wait.', de: 'Gruppen-Ratenlimit: max. 50 Übersetzungen pro Stunde. Bitte warten.', fa: 'محدودیت نرخ گروه: حداکثر ۵۰ ترجمه در ساعت. لطفاً صبر کنید.' },
  translate_rate_limit_day: { en: 'Daily limit: max 200 translations per day. Please wait.', de: 'Tageslimit: max. 200 Übersetzungen pro Tag. Bitte warten.', fa: 'محدودیت روزانه: حداکثر ۲۰۰ ترجمه در روز. لطفاً صبر کنید.' },
  translate_pair_working: { en: 'Translating into Persian and English…', de: 'Übersetze ins Persische und Englische…', fa: 'در حال ترجمه به فارسی و انگلیسی…' },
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
    en: 'Choose one of the common questions below. AI Support will answer it. You can also ask your own question.',
    de: 'Wähle unten eine häufige Frage aus. Der KI-Support beantwortet sie. Du kannst auch eine eigene Frage stellen.',
    fa: 'یکی از پرسش‌های پرتکرار زیر را انتخاب کنید تا پشتیبانی هوشمند پاسخ دهد. همچنین می‌توانید سؤال دلخواه خودتان را بپرسید.',
  },

  help_general: {
    en: `👤 General commands
/start – open the menu (language, rules, level)
/help – this help
/rules – show the rules again
/faq – frequently asked questions
/report – start writing a report (private chat)
/dictionary – suggest a word for vocabulary quizzes
/translate – show the original, Persian and English in a group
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
/translate – Original, Persisch und Englisch in der Gruppe anzeigen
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
/translate – نمایش متن اصلی، ترجمه فارسی و انگلیسی در گروه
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
    en: '📖 Command guide',
    de: '📖 Befehlsübersicht',
    fa: '📖 راهنمای دستورها',
  },
  b_ask_question: { en: '💬 Ask your question', de: '💬 Eigene Frage stellen', fa: '💬 سؤال خودتان را بپرسید' },
  deployment_update: {
    en: '🎉 The bot has been updated to {version}!\n\nTo apply the latest changes in your private chat, please send /start to the bot.',
    de: '🎉 Der Bot wurde auf {version} aktualisiert!\n\nDamit die Änderungen im privaten Chat übernommen werden, sende bitte /start an den Bot.',
    fa: '🎉 ربات به نسخه {version} به‌روزرسانی شد!\n\nبرای فعال شدن تغییرات جدید در گفت‌وگوی خصوصی، لطفاً دستور /start را برای ربات بفرستید.',
  },
};

export const BEGINNER_FAQ = {
  en: [
    'How do I join a learning group?',
    'What do A2, B1 and B2/C1 mean, and which level should I choose?',
    'How do I write and submit my daily report?',
    'Why might my report be rejected?',
    'What does the AI change in my report, and do I have to approve it?',
    'How can I see my streak and the group status?',
    'What happens if I miss a day, and how do I request an excuse?',
    'My invite link expired or does not work. What should I do?',
    'How do I leave the queue or change my group level?',
    'How do I add a word to the dictionary and use vocabulary quizzes?',
  ],
  de: [
    'Wie komme ich in eine Lerngruppe?',
    'Was bedeuten A2, B1 und B2/C1 und welches Niveau soll ich wählen?',
    'Wie schreibe und sende ich meinen Tagesbericht?',
    'Warum kann mein Bericht abgelehnt werden?',
    'Was ändert die KI an meinem Bericht und muss ich zustimmen?',
    'Wie sehe ich meine Serie und den Gruppenstatus?',
    'Was passiert, wenn ich einen Tag verpasse, und wie bitte ich um Entschuldigung?',
    'Mein Einladungslink ist abgelaufen oder funktioniert nicht. Was soll ich tun?',
    'Wie verlasse ich die Warteschlange oder ändere mein Niveau?',
    'Wie füge ich ein Wort zum Wörterbuch hinzu und nutze Vokabelquizze?',
  ],
  fa: [
    'چطور وارد یک گروه آموزشی شوم؟',
    'سطح‌های A2 و B1 و B2/C1 چه تفاوتی دارند و کدام را انتخاب کنم؟',
    'چطور گزارش روزانه‌ام را بنویسم و ارسال کنم؟',
    'چه دلایلی ممکن است باعث رد شدن گزارش من شود؟',
    'هوش مصنوعی چه تغییراتی در گزارش من می‌دهد و آیا باید آن را تأیید کنم؟',
    'چطور استریک و وضعیت گروه را ببینم؟',
    'اگر یک روز گزارش ندهم چه می‌شود و چطور درخواست معذوریت بدهم؟',
    'لینک دعوت من منقضی شده یا کار نمی‌کند؛ چه کار کنم؟',
    'چطور از صف خارج شوم یا سطح گروه را تغییر دهم؟',
    'چطور واژه‌ای به دیکشنری اضافه کنم و از کویز واژگان استفاده کنم؟',
  ],
};

export const BEGINNER_FAQ_CONTEXT = [
  {
    question: 'How do I join a learning group?',
    answer: 'Open the private bot chat and press Start. Choose a learning level and request a seat. If no seat is free, you stay in the queue; when a seat becomes available, the bot sends you a personal invite link. The link is for one person, can be used once, and expires after one hour. Do not share it.',
  },
  {
    question: 'What do A2, B1 and B2/C1 mean, and which level should I choose?',
    answer: 'A2, B1 and B2/C1 are the learning group levels. Choose the level that best matches your current German ability. If you are unsure, ask a group admin for guidance. After choosing a level, a change is normally available once per week.',
  },
  {
    question: 'How do I write and submit my daily report?',
    answer: 'Use the private bot menu and choose Write report. Send your own German draft in the private chat. The bot shows an AI revision, explanations and a translation. Review the revised text and confirm it when you are ready; only then is it posted to your assigned learning group.',
  },
  {
    question: 'Why might my report be rejected?',
    answer: 'A report can be rejected if it is too short for the group requirements, if the same text was already used in that group during the previous 30 days, if you already submitted a report for that day, or if the draft has expired. If the message is unclear, contact an admin.',
  },
  {
    question: 'What does the AI change in my report, and do I have to approve it?',
    answer: 'The AI helps correct German grammar, spelling and unnatural phrasing while preserving your meaning. It can also show explanations, useful vocabulary and a translation. It does not publish automatically: read the revision and press Confirm yourself when you agree with it.',
  },
  {
    question: 'How can I see my streak and the group status?',
    answer: 'Use the Streak button in the private bot menu to see your personal streak. The pinned group status report shows the last seven days: green means a report was submitted, yellow means the day was excused, red means a missed report, white means the member had not joined yet, and the open circle marks today while the day is still in progress.',
  },
  {
    question: 'What happens if I miss a day, and how do I request an excuse?',
    answer: 'In standard learning groups, the default is five days without a report in a month before automatic removal. An admin can excuse a day, for example because of illness; an excused day is not counted as missed. Exclusive groups do not use automatic missed-day removal. If you need an excuse, contact an admin.',
  },
  {
    question: 'My invite link expired or does not work. What should I do?',
    answer: 'Invite links are personal, single-use and valid for one hour. If the link expired or was already used, open the private bot and choose your learning level again to request a new place. If the problem continues, contact an admin. Do not use another member’s link.',
  },
  {
    question: 'How do I leave the queue or change my group level?',
    answer: 'Use the private bot menu to leave the queue if you no longer want a seat. If you already have a level, use Change level; level changes are normally limited to once per week. If a button is unavailable, the bot will show the reason or remaining wait time.',
  },
  {
    question: 'How do I add a word to the dictionary and use vocabulary quizzes?',
    answer: 'Send /dictionary followed by a German word, or reply to a message with /dictionary. The suggestion is saved and sent to admins for approval. Approved dictionary entries can be used in vocabulary quizzes. A quiz may appear in the report-publishing flow when one is available for you.',
  },
];

export const GROUP_ADMIN_HELP = `🛠 Group administration
/addgroup – register this group and select A2, B1 or B2-C1
/addgroup exclusive – register an invite-only group with manual admission
/removegroup – unregister this group
/invalidate – reply to a report to invalidate it
/kick ID – ban a member from this group
/unban ID – lift this group's ban. The user must request a new invite`;

export const ADMIN_HELP = `🛠 Bot administrator
/panel – open the private admin panel, including Suggestions and Group admission
/backup – export saved business records in private
/aitest – view AI routes and remaining local quotas\n/clearuserhistory ID – reset a designated test account
/ban ID and /unban ID in private – block or restore bot access
/restore ID – reinstate a user after a consent withdrawal and require new consent
/lockgroup and /unlockgroup – pause or resume admissions in a group, or open the private picker
/d_themes and /e_themes – pause or resume daily topics, or open the private picker

${GROUP_ADMIN_HELP}`;

export function t(lang, key, vars = {}) {
  const entry = S[key];
  if (entry == null) return key;
  let s = typeof entry === 'string' ? entry : (entry[lang] ?? entry.en);
  if (typeof s !== 'string') return key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

// Get rules with custom rules override (needs DB access, so use getRulesAsync in private.js)
export function getDefaultRules(lang) {
  const entry = S.rules;
  return entry[lang] ?? entry.en;
}

export function helpText(lang, includeAdmin = false) {
  const extra = {
    en: '/suggestions – Bugs and Recommendations (private chat)\n/points – Points display paused',
    de: '/suggestions – Fehler und Empfehlungen (privater Chat)\n/points – Punkteanzeige pausiert',
    fa: '/suggestions – اشکال‌ها و پیشنهادهای بهبود (چت خصوصی)\n/points – نمایش امتیازها موقتاً غیرفعال است',
  };
  return t(lang, 'help_general') + '\n' + (extra[lang] || extra.en) + (includeAdmin ? '\n\n' + ADMIN_HELP : '');
}
