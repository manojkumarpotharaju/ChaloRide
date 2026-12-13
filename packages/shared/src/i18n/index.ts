import { en, type Messages } from './en';
import { hi } from './hi';
import { te } from './te';

export const LANGUAGES = ['en', 'te', 'hi'] as const;
export type Lang = (typeof LANGUAGES)[number];
export const catalogs: Record<Lang, Messages> = { en, te, hi };
export { en, te, hi, type Messages };

/** Dotted keys of the catalog, e.g. "home.whereTo". */
type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Leaves<T> = T extends string ? never : { [K in keyof T]: T[K] extends string ? K : Join<K, Leaves<T[K]>> }[keyof T];
export type TKey = Leaves<Messages>;

export function lookup(lang: Lang, key: string): string | undefined {
  let cur: unknown = catalogs[lang];
  for (const part of key.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[part];
  return typeof cur === 'string' ? cur : undefined;
}

/** t('ride.eta', { time: '10:15' }). Falls back to English, then to the key itself. */
export function translate(lang: Lang, key: TKey | string, vars?: Record<string, string | number>): string {
  const s = lookup(lang, key) ?? lookup('en', key) ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? `{${k}}` : String(vars[k]))) : s;
}

const LOCALE: Record<Lang, string> = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' };
export const localeFor = (l: Lang) => LOCALE[l];

export function formatTime(iso: string | Date, lang: Lang): string {
  return new Date(iso).toLocaleTimeString(LOCALE[lang], { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
}
export function formatDate(iso: string | Date, lang: Lang): string {
  return new Date(iso).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'Asia/Kolkata' });
}
