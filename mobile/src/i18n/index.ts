import catalogs from "./catalogs.json";
import overrides from "./overrides.json";
export const languages = {
  en: { name: "English", native: "English", locale: "en-IN" },
  hi: { name: "Hindi", native: "हिन्दी", locale: "hi-IN" },
  te: { name: "Telugu", native: "తెలుగు", locale: "te-IN" },
  ta: { name: "Tamil", native: "தமிழ்", locale: "ta-IN" },
  or: { name: "Odia", native: "ଓଡ଼ିଆ", locale: "or-IN" },
  bn: { name: "Bengali", native: "বাংলা", locale: "bn-IN" },
  gu: { name: "Gujarati", native: "ગુજરાતી", locale: "gu-IN" },
  mr: { name: "Marathi", native: "मराठी", locale: "mr-IN" },
  kn: { name: "Kannada", native: "ಕನ್ನಡ", locale: "kn-IN" },
  ml: { name: "Malayalam", native: "മലയാളം", locale: "ml-IN" },
  pa: { name: "Punjabi", native: "ਪੰਜਾਬੀ", locale: "pa-IN" },
  as: { name: "Assamese", native: "অসমীয়া", locale: "as-IN" },
  ur: { name: "Urdu", native: "اردو", locale: "ur-IN" },
} as const;
export type Language = keyof typeof languages;
const data: Record<string, Record<string, string>> = Object.fromEntries(
  Object.entries(catalogs).map(([language, messages]) => [
    language,
    {
      ...(messages as Record<string, string>),
      ...(overrides as Record<string, Record<string, string>>)[language],
    },
  ]),
);
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = Object.keys(data.hi ?? {})
  .filter((key) => key.includes("{{"))
  .map((key) => ({
    key,
    regex: new RegExp(
      "^" +
        key
          .split(/\{\{\d+\}\}/)
          .map(escape)
          .join("(.+?)") +
        "$",
    ),
  }));
export function translate(value: string, language: Language): string {
  if (language === "en" || !value) return value;
  const key = normalize(value),
    dictionary = data[language] ?? {};
  if (dictionary[key]) return dictionary[key];
  for (const pattern of patterns) {
    const match = pattern.regex.exec(key);
    if (match && dictionary[pattern.key])
      return dictionary[pattern.key].replace(
        /\{\{(\d+)\}\}/g,
        (_, i) => match[Number(i) + 1] ?? "",
      );
  }
  return value;
}
