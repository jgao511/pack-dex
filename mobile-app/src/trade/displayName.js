// Match a folded copy only. Preserve the collector's spelling, accents and case.
export const substitutions = [
  "01345789аесорхуіјѕкмтαεορχικτ",
  "oieastbgaecopxyijskmtaeopxikt"
];
const [from, to] = substitutions;
const offensive = [
  "f+u+c+k+", "^f+u+k+$", "s+h+i+t+", "b+i+t+c+h+", "^c+u+n+t+", "c+u+n+t+$", "a+s+s+h+o+l+e+",
  "d+i+c+k+h+e+a+d+", "w+h+o+r+e+", "s+l+u+t+",
  "n+i+g+g+[ae]+r*", "f+a+g+g+o+t+", "r+e+t+a+r+d+", "^f+a+g+$",
  "n+a+z+i+", "h+i+t+l+e+r+", "killyourself", "^kys$", "killall",
  "p+o+r+n+", "hentai", "sexting", "onlyfans", "^sex(y)?$", "^xxx$",
];
const staff = [
  "packdex(admin|staff|support|team|mod|official|help)", "(admin|staff|support|team|mod|official|help)packdex",
  "^(packdex|admin|administrator|moderator|official|support|staff|packdexsecurity)$",
];
const contact = [
  "discord(gg|com)", "snapchat", "telegram", "whatsapp", "instagram", "cashapp", "venmo", "paypal", "https", "^www", "dotcom$", "dotnet$", "dotgg$", "^dmme$", "dmonly", "sendnudes"
];
export const blocked = [...offensive, ...staff, ...contact].join("|");
const rules = [
  [contact, "Remove contact details, links or payment handles."],
  [staff, "Choose a name that doesn’t suggest you represent PackDex."],
  [offensive, "This name may contain an offensive term. Choose another name."],
].map(([patterns, message]) => [new RegExp(patterns.join("|")), message]);

export function displayNameIssue(name) {
  if (typeof name !== "string" || Array.from(name).length < 2) return "Use at least 2 characters.";
  if (Array.from(name).length > 20) return "Use up to 20 characters.";
  const normalized = name.normalize("NFKC");
  if (name !== name.trim() || !/^[\p{L}\p{Nd} _-]+$/u.test(normalized) ||
      /[\u115f\u1160\u3164\uffa0]/u.test(name)) {
    return "Use only letters, numbers, spaces, hyphens or underscores.";
  }
  if (Array.from(normalized.replace(/[^\p{Nd}]/gu, "")).length >= 7) {
    return "Use fewer than 7 digits to keep phone numbers private.";
  }
  if (!/\p{L}/u.test(normalized)) return "Include at least one letter.";
  const compact = normalized.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f _-]/gu, "");
  const folded = Array.from(compact, c => {
    const index = from.indexOf(c);
    return index < 0 ? c : to[index];
  }).join("");
  const withoutDigits = compact.replace(/[0-9]+$/, "");
  for (const [pattern, message] of rules) {
    if (pattern.test(folded) || pattern.test(withoutDigits)) return message;
  }
  return "";
}

export function validDisplayName(name) {
  return !displayNameIssue(name);
}
