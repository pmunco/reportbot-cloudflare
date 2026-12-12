// Release metadata is bundled into each Worker version. Update this file and package.json
// for every release; the deployed Worker uses it to create an editable channel draft.
export const APP_VERSION = '2.6';

export const RELEASE_NOTES = [
  'انتخاب واژگان پیشنهادی از متن گزارش ساده‌تر شده و می‌توانید واژه‌ها را با دکمه انتخاب کنید؛ حداکثر پنج واژه قابل ثبت است.',
  'گفت‌وگوی ربات مرتب‌تر شده است؛ پیام‌های موقت و اعلان‌های اضافی پس از پایان کار یا شروع مرحله بعد پاک می‌شوند.',
  'گزارش اولیه در کنار نسخه بازنویسی‌شده حفظ می‌شود تا بتوانید متن اصلی و اصلاح‌شده را با هم مقایسه کنید.',
  'پاسخ‌های هوشمند و راهنمایی‌های ربات با قالب‌بندی خواناتر و سازگار با تلگرام نمایش داده می‌شوند.'
].join('\n');


export function announcementVersion(draft) {
  const slug = String(draft?.slug || '');
  if (slug === 'changelog-v1') return '1.1–1.8';
  if (slug === 'v2-intro') return '2.0–2.1';
  if (slug.startsWith('v2.1-')) return '2.1';
  if (slug === 'v2.3') return '2.3';
  // Intro and deployment-generated drafts describe the currently deployed bot.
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
