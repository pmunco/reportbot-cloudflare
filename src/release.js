// Release metadata is bundled into each Worker version. Update this file and package.json
// for every release; the deployed Worker uses it to create an editable channel draft.
export const APP_VERSION = '2.8.0';

export const RELEASE_NOTES = [
  'گزارش وضعیت روزانه فقط در گروه‌های آموزشی ثبت‌شده منتشر می‌شود؛ اعضای کانال اطلاع‌رسانی دیگر به‌عنوان اعضای گروه ثبت نمی‌شوند.',
  'بخش FAQ شامل ۱۰ پرسش مهم کاربران تازه‌کار است که پاسخ آن‌ها را پشتیبانی هوشمند ارائه می‌کند؛ امکان پرسیدن سؤال دلخواه نیز وجود دارد.',
  'کاربرانی که زبان ربات را آلمانی انتخاب می‌کنند، می‌توانند زبان ترجمه را فارسی یا انگلیسی تعیین کنند.',
  'در بخش اطلاعیه‌ها، نوشتن اطلاعیه و مشاهده پیش‌نویس‌ها جدا شده و پنج پیش‌نویس آخر نمایش داده می‌شود.',
  'دستور /translate برای ترجمه پیام‌ها و /dictionary برای پیشنهاد واژه‌ها همچنان در دسترس است.',
  'قوانین و راهنمای دستورهای ربات شفاف‌تر شده‌اند.'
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
