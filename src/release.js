// Release metadata is bundled into each Worker version. Update this file and package.json
// for every release; the deployed Worker uses it to create an editable channel draft.
export const APP_VERSION = '2.7.2';

export const RELEASE_NOTES = [
  'رفع مشکل ارسال تکراری پیام‌های اطلاع‌رسانی؛ در صورت محدودیت تلگرام، ارسال از همان گیرنده ادامه پیدا می‌کند.',
  'محدودیت ترجمه گروهی اکنون در برابر درخواست‌های هم‌زمان مقاوم است و شمارش درخواست‌ها به‌صورت اتمیک در پایگاه داده انجام می‌شود.',
  'پیش‌نویس‌های در حال انتشار از پاک‌سازی خودکار اعلان‌ها محفوظ می‌مانند.',
  'پیش از اولین ترجمه گروهی، درباره پردازش متن توسط سرویس هوش مصنوعی و ثبت گفتگو برای بررسی ادمین اطلاع‌رسانی می‌شود.',
  'دستور /translate برای ترجمه پیام‌ها و /dictionary برای پیشنهاد واژه‌ها همچنان در دسترس است.'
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
  const slugVersion = slug.match(/(?:^|-)v(\d+)-(\d+)$/i);
  if (slugVersion) return `${slugVersion[1]}.${slugVersion[2]}`;
  const footerVersion = String(draft?.text || '').match(/نسخه ربات:\s*v?(\d+(?:\.\d+)+)/i);
  if (footerVersion) return footerVersion[1];
  // Intro and new/manual drafts describe the currently deployed bot.
  return APP_VERSION;
}

export function withVersionFooter(text, version = APP_VERSION) {
  const label = `v${String(version || APP_VERSION).replace(/^v/i, '')}`;
  const footerPattern = /\n*<i>\s*📦\s*نسخه ربات:\s*[^<]*<\/i>\s*$/i;
  const plainPattern = /\n*📦\s*نسخه ربات:\s*[^\n]*\s*$/i;
  let body = String(text || '').trim().replace(footerPattern, '').trim();
  body = body.replace(plainPattern, '').trim();
  const safeLabel = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `${body}\n\n<i>📦 نسخه ربات: ${safeLabel}</i>`;
}
