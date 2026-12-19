export const RTL_LANGUAGE_CODES = new Set([
  'ar',
  'arc',
  'ckb',
  'dv',
  'fa',
  'he',
  'iw',
  'ku',
  'ps',
  'sd',
  'ug',
  'ur',
  'yi',
]);

const SUBDIVISION_EMOJIS = {
  'es-ct': '🇪🇸',
  'es-ga': '🇪🇸',
  'es-pv': '🇪🇸',
  'gb-eng': '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
  'gb-sct': '🏴󠁧󠁢󠁳󠁣󠁴󠁿',
  'gb-wls': '🏴󠁧󠁢󠁷󠁬󠁳󠁿',
  'iq-kr': '🇮🇶',
  un: '🇺🇳',
  eu: '🇪🇺',
};

export function countryCodeToFlagEmoji(rawFlagCode) {
  if (typeof rawFlagCode !== 'string') {
    return '🇺🇳';
  }
  const lower = rawFlagCode.trim().toLowerCase();
  if (!lower) {
    return '🇺🇳';
  }
  if (SUBDIVISION_EMOJIS[lower]) {
    return SUBDIVISION_EMOJIS[lower];
  }

  const baseRegion = lower.split('-')[0].toUpperCase();
  if (!/^[A-Z]{2}$/.test(baseRegion)) {
    return '🇺🇳';
  }

  const codePoints = [...baseRegion].map((char) => 0x1f1e6 + (char.charCodeAt(0) - 65));
  return String.fromCodePoint(...codePoints);
}

export function extractCountryCode(rawFlagCode) {
  if (typeof rawFlagCode !== 'string') {
    return 'UN';
  }
  const lower = rawFlagCode.trim().toLowerCase();
  if (lower === 'un' || lower === 'eu') {
    return lower.toUpperCase();
  }
  const base = lower.split('-')[0].toUpperCase();
  return /^[A-Z]{2}$/.test(base) ? base : 'UN';
}

export function normalizeLanguageCode(rawCode) {
  if (typeof rawCode !== 'string') {
    return 'en';
  }
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return 'en';
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'iw') return 'he';
  if (lower === 'jw') return 'jv';
  if (lower === 'zh' || lower === 'zh-cn' || lower === 'zh-hans') return 'zh-CN';
  if (lower === 'zh-tw' || lower === 'zh-hant' || lower === 'zh-hk') return 'zh-TW';
  if (lower === 'mni-mtei') return 'mni-Mtei';

  const parts = trimmed.split('-');
  if (parts.length === 1) {
    return parts[0].toLowerCase();
  }
  return `${parts[0].toLowerCase()}-${parts.slice(1).join('-')}`;
}

export function isRtlLanguage(code) {
  const normalized = normalizeLanguageCode(code).toLowerCase();
  const base = normalized.split('-')[0];
  return RTL_LANGUAGE_CODES.has(normalized) || RTL_LANGUAGE_CODES.has(base);
}

// [code, englishName, nativeName, flagCode]
const RAW_LANGUAGES = [
  ['en', 'English', 'English', 'us'],
  ['af', 'Afrikaans', 'Afrikaans', 'za'],
  ['sq', 'Albanian', 'Shqip', 'al'],
  ['am', 'Amharic', 'አማርኛ', 'et'],
  ['ar', 'Arabic', 'العربية', 'sa'],
  ['hy', 'Armenian', 'Հայերեն', 'am'],
  ['as', 'Assamese', 'অসমীয়া', 'in'],
  ['ay', 'Aymara', 'Aymar aru', 'bo'],
  ['az', 'Azerbaijani', 'Azərbaycan', 'az'],
  ['bm', 'Bambara', 'Bamanankan', 'ml'],
  ['eu', 'Basque', 'Euskara', 'es-pv'],
  ['be', 'Belarusian', 'Беларуская', 'by'],
  ['bn', 'Bengali', 'বাংলা', 'bd'],
  ['bho', 'Bhojpuri', 'भोजपुरी', 'in'],
  ['bs', 'Bosnian', 'Bosanski', 'ba'],
  ['bg', 'Bulgarian', 'Български', 'bg'],
  ['ca', 'Catalan', 'Català', 'es-ct'],
  ['ceb', 'Cebuano', 'Cebuano', 'ph'],
  ['ny', 'Chichewa', 'Chichewa', 'mw'],
  ['zh-CN', 'Chinese (Simplified)', '简体中文', 'cn'],
  ['zh-TW', 'Chinese (Traditional)', '繁體中文', 'tw'],
  ['co', 'Corsican', 'Corsu', 'fr'],
  ['hr', 'Croatian', 'Hrvatski', 'hr'],
  ['cs', 'Czech', 'Čeština', 'cz'],
  ['da', 'Danish', 'Dansk', 'dk'],
  ['dv', 'Dhivehi', 'ދިވެހި', 'mv'],
  ['doi', 'Dogri', 'डोगरी', 'in'],
  ['nl', 'Dutch', 'Nederlands', 'nl'],
  ['eo', 'Esperanto', 'Esperanto', 'un'],
  ['et', 'Estonian', 'Eesti', 'ee'],
  ['ee', 'Ewe', 'Eʋegbe', 'tg'],
  ['tl', 'Filipino', 'Filipino', 'ph'],
  ['fi', 'Finnish', 'Suomi', 'fi'],
  ['fr', 'French', 'Français', 'fr'],
  ['fy', 'Frisian', 'Frysk', 'nl'],
  ['gl', 'Galician', 'Galego', 'es-ga'],
  ['ka', 'Georgian', 'ქართული', 'ge'],
  ['de', 'German', 'Deutsch', 'de'],
  ['el', 'Greek', 'Ελληνικά', 'gr'],
  ['gn', 'Guarani', "Avañe'ẽ", 'py'],
  ['gu', 'Gujarati', 'ગુજરાતી', 'in'],
  ['ht', 'Haitian Creole', 'Kreyòl ayisyen', 'ht'],
  ['ha', 'Hausa', 'Hausa', 'ng'],
  ['haw', 'Hawaiian', 'ʻŌlelo Hawaiʻi', 'us'],
  ['he', 'Hebrew', 'עברית', 'il'],
  ['hi', 'Hindi', 'हिन्दी', 'in'],
  ['hmn', 'Hmong', 'Hmoob', 'la'],
  ['hu', 'Hungarian', 'Magyar', 'hu'],
  ['is', 'Icelandic', 'Íslenska', 'is'],
  ['ig', 'Igbo', 'Igbo', 'ng'],
  ['ilo', 'Ilocano', 'Ilokano', 'ph'],
  ['id', 'Indonesian', 'Bahasa Indonesia', 'id'],
  ['ga', 'Irish', 'Gaeilge', 'ie'],
  ['it', 'Italian', 'Italiano', 'it'],
  ['ja', 'Japanese', '日本語', 'jp'],
  ['jv', 'Javanese', 'Basa Jawa', 'id'],
  ['kn', 'Kannada', 'ಕನ್ನಡ', 'in'],
  ['kk', 'Kazakh', 'Қазақ тілі', 'kz'],
  ['km', 'Khmer', 'ខ្មែរ', 'kh'],
  ['rw', 'Kinyarwanda', 'Kinyarwanda', 'rw'],
  ['kok', 'Konkani', 'कोंकणी', 'in'],
  ['ko', 'Korean', '한국어', 'kr'],
  ['kri', 'Krio', 'Krio', 'sl'],
  ['ku', 'Kurdish (Kurmanji)', 'Kurdî', 'iq-kr'],
  ['ckb', 'Kurdish (Sorani)', 'کوردیی ناوەندی', 'iq-kr'],
  ['ky', 'Kyrgyz', 'Кыргызча', 'kg'],
  ['lo', 'Lao', 'ລາວ', 'la'],
  ['la', 'Latin', 'Latina', 'va'],
  ['lv', 'Latvian', 'Latviešu', 'lv'],
  ['ln', 'Lingala', 'Lingála', 'cd'],
  ['lt', 'Lithuanian', 'Lietuvių', 'lt'],
  ['lg', 'Luganda', 'Luganda', 'ug'],
  ['lb', 'Luxembourgish', 'Lëtzebuergesch', 'lu'],
  ['mk', 'Macedonian', 'Македонски', 'mk'],
  ['mai', 'Maithili', 'मैथिली', 'in'],
  ['mg', 'Malagasy', 'Malagasy', 'mg'],
  ['ms', 'Malay', 'Bahasa Melayu', 'my'],
  ['ml', 'Malayalam', 'മലയാളം', 'in'],
  ['mt', 'Maltese', 'Malti', 'mt'],
  ['mi', 'Maori', 'Te Reo Māori', 'nz'],
  ['mr', 'Marathi', 'मराठी', 'in'],
  ['mni-Mtei', 'Meiteilon (Manipuri)', 'ꯃꯩꯇꯩꯂꯣꯟ', 'in'],
  ['lus', 'Mizo', 'Mizo ṭawng', 'in'],
  ['mn', 'Mongolian', 'Монгол', 'mn'],
  ['my', 'Myanmar (Burmese)', 'မြန်မာ', 'mm'],
  ['ne', 'Nepali', 'नेपाली', 'np'],
  ['no', 'Norwegian', 'Norsk', 'no'],
  ['or', 'Odia (Oriya)', 'ଓଡ଼ିଆ', 'in'],
  ['om', 'Oromo', 'Afaan Oromoo', 'et'],
  ['ps', 'Pashto', 'پښتو', 'af'],
  ['fa', 'Persian', 'فارسی', 'ir'],
  ['pl', 'Polish', 'Polski', 'pl'],
  ['pt', 'Portuguese', 'Português', 'pt'],
  ['pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'in'],
  ['qu', 'Quechua', 'Runasimi', 'pe'],
  ['ro', 'Romanian', 'Română', 'ro'],
  ['ru', 'Russian', 'Русский', 'ru'],
  ['sm', 'Samoan', 'Gagana Sāmoa', 'ws'],
  ['sa', 'Sanskrit', 'संस्कृतम्', 'in'],
  ['gd', 'Scots Gaelic', 'Gàidhlig', 'gb-sct'],
  ['nso', 'Sepedi', 'Sepedi', 'za'],
  ['sr', 'Serbian', 'Српски', 'rs'],
  ['st', 'Sesotho', 'Sesotho', 'ls'],
  ['sn', 'Shona', 'ChiShona', 'zw'],
  ['sd', 'Sindhi', 'سنڌي', 'pk'],
  ['si', 'Sinhala', 'සිංහල', 'lk'],
  ['sk', 'Slovak', 'Slovenčina', 'sk'],
  ['sl', 'Slovenian', 'Slovenščina', 'si'],
  ['so', 'Somali', 'Soomaaliga', 'so'],
  ['es', 'Spanish', 'Español', 'es'],
  ['su', 'Sundanese', 'Basa Sunda', 'id'],
  ['sw', 'Swahili', 'Kiswahili', 'ke'],
  ['sv', 'Swedish', 'Svenska', 'se'],
  ['tg', 'Tajik', 'Тоҷикӣ', 'tj'],
  ['ta', 'Tamil', 'தமிழ்', 'in'],
  ['tt', 'Tatar', 'Татарча', 'ru'],
  ['te', 'Telugu', 'తెలుగు', 'in'],
  ['th', 'Thai', 'ไทย', 'th'],
  ['ti', 'Tigrinya', 'ትግርኛ', 'er'],
  ['ts', 'Tsonga', 'Xitsonga', 'za'],
  ['tr', 'Turkish', 'Türkçe', 'tr'],
  ['tk', 'Turkmen', 'Türkmençe', 'tm'],
  ['ak', 'Twi', 'Twi', 'gh'],
  ['uk', 'Ukrainian', 'Українська', 'ua'],
  ['ur', 'Urdu', 'اردو', 'pk'],
  ['ug', 'Uyghur', 'ئۇيغۇرچە', 'cn'],
  ['uz', 'Uzbek', 'Oʻzbekcha', 'uz'],
  ['vi', 'Vietnamese', 'Tiếng Việt', 'vn'],
  ['cy', 'Welsh', 'Cymraeg', 'gb-wls'],
  ['xh', 'Xhosa', 'isiXhosa', 'za'],
  ['yi', 'Yiddish', 'ייִדיש', 'il'],
  ['yo', 'Yoruba', 'Yorùbá', 'ng'],
  ['zu', 'Zulu', 'isiZulu', 'za'],
];

export const WORLD_LANGUAGES = Object.freeze(
  RAW_LANGUAGES.map(([code, name, nativeName, flagCode]) =>
    Object.freeze({
      code,
      name,
      nativeName,
      flagCode,
      countryCode: extractCountryCode(flagCode),
      flag: countryCodeToFlagEmoji(flagCode),
      rtl: isRtlLanguage(code),
    })
  )
);

const LANGUAGE_MAP = new Map(WORLD_LANGUAGES.map((entry) => [entry.code.toLowerCase(), entry]));

export function resolveFlagForLanguage(code) {
  const normalized = normalizeLanguageCode(code);
  const targetLower = normalized.toLowerCase();

  const exact = LANGUAGE_MAP.get(targetLower);
  if (exact) {
    return {
      flagCode: exact.flagCode,
      countryCode: exact.countryCode,
      flag: exact.flag,
    };
  }

  const parts = targetLower.split('-');
  if (parts.length >= 2) {
    const regionCandidate = parts[parts.length - 1];
    if (/^[a-z]{2}$/.test(regionCandidate)) {
      return {
        flagCode: regionCandidate,
        countryCode: regionCandidate.toUpperCase(),
        flag: countryCodeToFlagEmoji(regionCandidate),
      };
    }
  }

  const base = LANGUAGE_MAP.get(parts[0]);
  if (base) {
    return {
      flagCode: base.flagCode,
      countryCode: base.countryCode,
      flag: base.flag,
    };
  }

  return {
    flagCode: 'un',
    countryCode: 'UN',
    flag: '🇺🇳',
  };
}

export function findLanguageMeta(code, list = WORLD_LANGUAGES) {
  const normalized = normalizeLanguageCode(code);
  const targetLower = normalized.toLowerCase();
  const fallbackFlag = resolveFlagForLanguage(normalized);

  const fromList = Array.isArray(list)
    ? list.find((entry) => entry.code.toLowerCase() === targetLower)
    : null;
  if (fromList) {
    return {
      ...fallbackFlag,
      ...fromList,
    };
  }

  const fromMap = LANGUAGE_MAP.get(targetLower);
  if (fromMap) {
    return fromMap;
  }

  return {
    code: normalized,
    name: normalized.toUpperCase(),
    nativeName: normalized.toUpperCase(),
    ...fallbackFlag,
    rtl: isRtlLanguage(normalized),
  };
}
