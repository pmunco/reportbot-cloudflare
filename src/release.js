// Release metadata is bundled into each Worker version. Update this file and package.json
// for every release; the deployed Worker uses it to create an editable channel draft.
export const APP_VERSION = '3.1';

export const RELEASE_NOTES = [
  'قوانین به فارسی یا انگلیسی فرستاده می‌شود. در رابط آلمانی، زبان ترجمه را انتخاب کنید.',
  'برای تمرین‌های خیالی، در صورت دسترسی می‌توانید بررسی اختیاری با Gemini را برای یک متن انتخاب کنید. پیش از انتخاب، توضیحات حریم خصوصی را بخوانید.',
  'دکمهٔ منو در گفت‌وگوی خصوصی، منوی اصلی ربات را باز می‌کند. دستور /start هم همچنان در دسترس است.',
  'در بخش پیشنهادها می‌توانید اشکال یا پیشنهاد خود را ثبت و نتیجهٔ بررسی را پیگیری کنید.',
  'نمایش امتیازها موقتاً غیرفعال است. امتیازهای قبلی شما محفوظ می‌ماند.',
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
