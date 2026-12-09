import { format, register, type LocaleFunc } from 'timeago.js';
import bg from 'timeago.js/esm/lang/bg';
import bnIN from 'timeago.js/esm/lang/bn_IN';
import cs from 'timeago.js/esm/lang/cs';
import de from 'timeago.js/esm/lang/de';
import es from 'timeago.js/esm/lang/es';
import fr from 'timeago.js/esm/lang/fr';
import gl from 'timeago.js/esm/lang/gl';
import idID from 'timeago.js/esm/lang/id_ID';
import it from 'timeago.js/esm/lang/it';
import ko from 'timeago.js/esm/lang/ko';
import nbNO from 'timeago.js/esm/lang/nb_NO';
import nl from 'timeago.js/esm/lang/nl';
import pl from 'timeago.js/esm/lang/pl';
import ptBR from 'timeago.js/esm/lang/pt_BR';
import ru from 'timeago.js/esm/lang/ru';
import tr from 'timeago.js/esm/lang/tr';
import uk from 'timeago.js/esm/lang/uk';
import vi from 'timeago.js/esm/lang/vi';
import zhTW from 'timeago.js/esm/lang/zh_TW';

const EXTRA_LOCALES: Record<string, LocaleFunc> = {
  bg,
  bn: bnIN,
  cs,
  de,
  es,
  fr,
  gl,
  id: idID,
  it,
  ko,
  nb: nbNO,
  nl,
  pl,
  'pt-BR': ptBR,
  ru,
  tr,
  uk,
  vi,
  'zh-HK': zhTW,
  'zh-TW': zhTW,
};

let initialized = false;

function ensureRegistered() {
  if (initialized) {
    return;
  }
  for (const [code, fn] of Object.entries(EXTRA_LOCALES)) {
    register(code, fn);
  }
  initialized = true;
}

export function resolveTimeagoLocale(localeCode: string): string {
  if (localeCode === 'zh-CN') return 'zh_CN';
  if (localeCode in EXTRA_LOCALES) return localeCode;
  return 'en_US';
}

export function formatTimeAgo(date: Date, localeCode: string): string {
  ensureRegistered();
  return format(date, resolveTimeagoLocale(localeCode));
}
