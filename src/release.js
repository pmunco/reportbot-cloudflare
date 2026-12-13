// Release metadata is bundled into each Worker version. Update this file and package.json
// for every release; the deployed Worker uses it to create an editable channel draft.
export const APP_VERSION = '2.9.0';

export const RELEASE_NOTES = [
  'آزمون درک مطلب گزارش‌ها از حالت چهارگزینه‌ای به پاسخ تشریحی تغییر کرد؛ کاربر پاسخ را تایپ می‌کند و هوش مصنوعی معنی آن را بررسی می‌کند.',
  'نام نویسنده گزارش در جدول امتیازات درک مطلب نمایش داده نمی‌شود، اما نویسنده همچنان می‌تواند در آزمون شرکت کند. عنوان‌های undefined نیز اصلاح شدند.',
  'پیشنهادهای واژه‌نامه شامل اصطلاحات مفید استخراج‌شده از بازخورد هوش مصنوعی هم می‌شوند؛ کاربران می‌توانند واژه‌ها را با ویرگول یا خط جدید جدا کنند و تا ۱۰ مورد بفرستند.',
  'اعلان پیشنهاد واژه برای مدیر در مسیر /dictionary اکنون گزینه‌های تأیید، رد، بررسی در آینده و ویرایش دارد؛ ترجمه قابل مشاهده فقط شامل فارسی و انگلیسی است.',
  'در صورت انتخاب واژه‌نامه از روی یک جمله ترجمه‌شده، ربات اصطلاح یا عبارت آلمانی مفید را به‌جای کل جمله پیشنهاد می‌کند.',
  'پس از تأیید واژه‌های پیشنهادی، دکمه بازگشت به پنل مدیریت نمایش داده می‌شود.',
  'گزارش اصلاح‌شده در پیام خصوصی به‌صورت بلوک تک‌فاصله‌ای تلگرام ارسال می‌شود تا با یک لمس قابل کپی باشد.',
  'یادآوری انتشار نسخه پس از باز کردن پیش‌نویس حذف می‌شود و فایل PDF قوانین پس از پذیرش کاربر از گفت‌وگو پاک می‌شود.',
  'دستور /translate اکنون ترجمه فارسی و انگلیسی را با هم ارائه می‌کند؛ برای متن‌های بلند دو پیام جداگانه ارسال می‌شود تا ترجمه‌ها ناقص نشوند.',
].join('\n');

export function announcementVersion(draft) {
  const slug = String(draft?.slug || '');
  if (slug === 'changelog-v1') return '1.1–1.8';
  if (slug === 'v2-intro') return '2.0–2.1';
  if (slug === 'v2.1-help-updates') return '2.2';
  if (slug.startsWith('v2.1-')) return '2.1';
  if (slug === 'v2.2') return '2.2';
  if (slug === 'v2.3') return '2.3';
  // Keep old deployment drafts on the version they were created for.
  const slugVersion = slug.match(/(?:^|-)v(\d+)-(\d+)(?:-(\d+))?$/i);
  if (slugVersion) return `${slugVersion[1]}.${slugVersion[2]}${slugVersion[3] ? `.${slugVersion[3]}` : ''}`;
  const footerVersion = String(draft?.text || '').match(/نسخه ربات:\s*v?(\d+(?:\.\d+)+)/i);
  if (footerVersion) return footerVersion[1];
  return APP_VERSION;
}

export function withVersionFooter(text, version = APP_VERSION) {
  const label = `v${String(version || APP_VERSION).replace(/^v/i, '')}`;
  const footerPattern = /\n*<i>\s*📦\s*نسخه ربات:\s*[^<]*<\/i>/gi;
  const plainPattern = /\n*📦\s*نسخه ربات:\s*[^\n]*/gi;
  let body = String(text || '').replace(footerPattern, '').replace(plainPattern, '').trim();
  const safeLabel = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `${body}\n\n<i>📦 نسخه ربات: ${safeLabel}</i>`;
}
