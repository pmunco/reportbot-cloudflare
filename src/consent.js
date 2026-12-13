export const RULES_VERSION = '2026-12-13-rules-1';

export const WITHDRAWAL_PHRASES = Object.freeze({
  en: 'I CONFIRM THAT I WANT TO WITHDRAW MY CONSENT AND UNDERSTAND ALL THE CONSEQUENCES.',
  de: 'ICH BESTÄTIGE, DASS ICH MEINE EINWILLIGUNG WIDERRUFEN MÖCHTE UND ALLE FOLGEN VERSTEHE.',
  fa: 'تأیید می‌کنم که می‌خواهم رضایتم را پس بگیرم و تمام پیامدهای آن را درک کرده‌ام.',
});

export function hasCurrentConsent(user) {
  return Boolean(user && Number(user.rules_ok) === 1 && user.consent_version === RULES_VERSION && !user.consent_withdrawn_at);
}
