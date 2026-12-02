import { useLocales } from 'expo-localization';
import { en } from './en';
type Messages<T> = T extends string
  ? string
  : T extends readonly (infer Item)[]
    ? readonly Messages<Item>[]
    : { [K in keyof T]: Messages<T[K]> };
const catalog: Readonly<Record<string, Messages<typeof en>>> = { en };
export function useMessages() {
  const locales = useLocales();
  return catalog[locales[0]?.languageCode ?? 'en'] ?? en;
}
