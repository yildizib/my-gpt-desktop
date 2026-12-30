import type { MaskingRule } from "./masking-rules";

/** The headings of the rule list, in the order they are shown. */
export const RULE_GROUPS = [
  "My rules",
  "Personal",
  "Finance",
  "Business",
  "Messages",
  "Passwords and keys",
  "Engineering",
] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number];

/*
 * Building blocks. Rules ignore case, but "İ" and "ı" have no case partner in a regular
 * expression, so words with an "i" spell out all of them. Nothing here looks behind a match
 * (older macOS web views cannot): the part to mask is the group named "value" instead.
 */
const raw = String.raw;
const START = raw`(?:^|[^\w])`;
const I = "[iıİ]";
/** "no", "number", "kodu" and the like between the subject and its number. */
const NUMBER_WORD = raw`[ \t]{1,3}(?:no|nr|numaras?[iıİ]?|number|kodu?|code|ref)(?!\w)[ \t.:#=]{0,4}`;
/** A reference such as TKL-2026/0145: it has a digit and ends in a letter or digit. */
const REFERENCE = raw`(?<value>(?=[\w\-\/.]{0,30}\d)[a-z0-9][\w\-\/.]{0,30}[a-z0-9])`;
const numbered = (words: string) => `${START}(?:${words})${NUMBER_WORD}${REFERENCE}`;

const AMOUNT = raw`\d(?:[\d.,]{0,18}\d)?(?:[ ]?(?:bin|milyon|milyar|million|billion|k|mn|bn|m))?`;
/** Units, words and months that stand between two numbers in ordinary text. */
const NOT_PLATE =
  "[GMKT]B|TL|TRY|USD|EUR|GBP|AED|KG|GR|[CMK]M|ML|LT|HZ|DK|SN|AY|YIL|GUN|BIN|VE|ILE|TO|OF|AND|OR|IN|AT|BY|MIN|MAX|SEC|JAN|FEB|MAR|APR|MAY|JU[NL]|AUG|SEP|OCT|NOV|DEC|OCA|NIS|HAZ|TEM|EYL|EKI|KAS|ARA";
const PLATE_LETTER = "[A-PR-VYZ]";

type Row = [
  id: string,
  group: RuleGroup,
  name: string,
  kind: string,
  pattern: string,
  enabled?: false,
];

/** In the order they run: a rule never sees what an earlier one has masked. */
const ROWS: Row[] = [
  [
    "private-key",
    "Passwords and keys",
    "Private key block",
    "PRIVATEKEY",
    raw`-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[\s\S]*?-----END [A-Z ]{0,30}PRIVATE KEY-----`,
  ],
  ["jwt", "Passwords and keys", "JSON web token", "JWT", raw`\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}`],
  [
    "api-key",
    "Passwords and keys",
    "API key (OpenAI, GitHub, GitLab, AWS, Google, Slack)",
    "APIKEY",
    raw`\b(?:sk-[\w-]{20,}|gh[pousr]_[a-z0-9]{36,}|github_pat_\w{22,}|glpat-[\w-]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{35}|xox[abeoprs]-[\w-]{10,})(?![\w-])`,
  ],
  [
    "webhook",
    "Passwords and keys",
    "Webhook address",
    "WEBHOOK",
    raw`https?:\/\/(?:hooks\.slack\.com\/(?:services|workflows)|(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks|[\w-]+\.webhook\.office\.com)\/[^\s<>"')]+`,
  ],
  [
    "auth-header",
    "Passwords and keys",
    "Authorization header",
    "SECRET",
    raw`\b(?:bearer|basic)[ ](?<value>(?=[a-z._~+\/\-]{0,60}\d)[a-z0-9._~+\/\-]{16,}={0,2})`,
  ],
  [
    "link-token",
    "Passwords and keys",
    "Token in a link",
    "SECRET",
    raw`[?&](?:token|access_token|sig|signature|key|code|x-amz-signature)=(?<value>[^\s&#"'<>]{6,})`,
  ],
  [
    "link-password",
    "Passwords and keys",
    "Password in a link",
    "SECRET",
    raw`:\/\/[^\s:\/@]{1,100}:(?<value>[^\s\/@]{1,200})(?=@)`,
  ],
  [
    "secret",
    "Passwords and keys",
    "Password or secret after its name",
    "SECRET",
    raw`(?:password|passwd|pwd|passphrase|secret|token|api[_-]?key|access[_-]?key|accountkey|parola|[şs]${I}fre)["']?[ \t]{0,3}[:=][ \t]{0,3}["']?(?!(?:string|str|number|int|bool|boolean|null|none|undefined|true|false|any|unknown)(?!\w))(?<value>[^\s"',;<>&]{4,})`,
  ],
  [
    "meeting",
    "Messages",
    "Meeting link (Zoom, Meet, Teams)",
    "LINK",
    raw`https?:\/\/(?:(?:[\w-]+\.)?zoom\.us\/(?:j|my)|meet\.google\.com|teams\.microsoft\.com\/(?:l\/meetup-join|meet)|teams\.live\.com\/meet)\/[^\s<>"')]+`,
  ],
  [
    "share-link",
    "Messages",
    "File sharing link",
    "LINK",
    raw`https?:\/\/(?:(?:drive|docs)\.google\.com|(?:www\.)?dropbox\.com|1drv\.ms|we\.tl|[\w-]+\.sharepoint\.com)\/[^\s<>"')]+`,
  ],
  ["email", "Personal", "Email address", "EMAIL", raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`],
  [
    "iban",
    "Finance",
    "IBAN (Turkey and international)",
    "IBAN",
    raw`\bTR\d{2}(?:[ \t-]?\d{4}){5}[ \t-]?\d{2}\b|\b[A-Z]{2}\d{2}(?=(?:[A-Z ]{0,6}\d){10})[ ]?[A-Z0-9]{4}(?:[ ]?(?=[A-Z]{0,3}\d)[A-Z0-9]{4}){1,6}(?:[ ]?\d[A-Z0-9]{0,2})?\b`,
  ],
  [
    "swift",
    "Finance",
    "SWIFT / BIC code",
    "SWIFT",
    raw`${START}(?:swift|bic)(?:[ \/]{1,3}(?:bic|code|kodu?)[ :]{1,3}|[ ]?:[ ]{0,3})(?<value>[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)(?!\w)`,
  ],
  [
    "card",
    "Finance",
    "Payment card (Visa, Mastercard, Troy, Amex)",
    "CARD",
    raw`(?:^|[^\w.])(?<value>(?:4\d{3}|5[1-5]\d{2}|2[2-7]\d{2}|9792|6\d{3})(?:[ -]?\d{4}){3}|3[47]\d{2}[ -]?\d{6}[ -]?\d{5})(?!\w)`,
  ],
  [
    "cvv",
    "Finance",
    "Card security code",
    "CVV",
    raw`${START}(?:cvv2?|cvc2?|g[üu]venl${I}k kodu)[ :.]{1,3}(?<value>\d{3,4})(?!\w)`,
  ],
  [
    "account",
    "Finance",
    "Bank account number",
    "ACCOUNT",
    raw`${START}(?:hesap|account)${NUMBER_WORD}(?<value>\d(?:[ \t-]?\d){4,15})(?!\d)`,
  ],
  [
    "tax-number",
    "Finance",
    "Tax number (VKN)",
    "TAXNO",
    raw`${START}(?:vkn[ \t.:#]{1,4}|verg${I}(?:[ ]k${I}ml${I}k)?${NUMBER_WORD})(?<value>\d{10})(?!\d)`,
  ],
  [
    "mersis",
    "Business",
    "MERSIS number",
    "MERSIS",
    raw`${START}mers${I}s(?:${NUMBER_WORD}|[ \t.:#]{1,4})(?<value>0\d{15})(?!\d)`,
  ],
  [
    "trade-registry",
    "Business",
    "Trade registry number",
    "REGISTRY",
    numbered(`t${I}caret s${I}c${I}l`),
  ],
  [
    "quote",
    "Business",
    "Quote number",
    "QUOTE",
    numbered(`tekl${I}f|quote|quotation|offer|proposal`),
  ],
  [
    "order",
    "Business",
    "Order number",
    "ORDER",
    numbered(`s${I}par${I}[şs]|purchase order|order|po`),
  ],
  [
    "e-invoice",
    "Business",
    "E-invoice number",
    "INVOICE",
    raw`${START}(?<value>[A-Z][A-Z0-9]{2}20\d{11})(?!\w)`,
  ],
  [
    "invoice",
    "Business",
    "Invoice or delivery note number",
    "INVOICE",
    numbered(`fatura|${I}rsal${I}ye|invoice`),
  ],
  [
    "contract",
    "Business",
    "Contract or tender number",
    "CONTRACT",
    numbered(`s[öo]zle[şs]me|${I}hale|contract|tender`),
  ],
  [
    "customer",
    "Business",
    "Customer number",
    "CUSTOMER",
    numbered(`m[üu][şs]ter${I}|car${I}|abone|customer|client`),
  ],
  ["project", "Business", "Project code", "PROJECT", numbered("proje|project")],
  [
    "shipment",
    "Business",
    "Shipment tracking number",
    "SHIPMENT",
    numbered(`tak${I}p|g[öo]nder${I}|kargo|tracking|shipment`),
  ],
  [
    "parcel",
    "Business",
    "Land parcel (ada / parsel)",
    "PARCEL",
    raw`${START}(?<value>ada[ :.]{1,3}(?:no[ :.]{1,3})?\d{1,5}[ ,\-\/]{1,4}parsel[ :.]{1,3}(?:no[ :.]{1,3})?\d{1,5})`,
  ],
  ["passport", "Personal", "Passport number", "PASSPORT", numbered("pasaport|passport")],
  [
    "social-security",
    "Personal",
    "Social security number (SGK)",
    "SGK",
    numbered(`(?:sgk|ssk)(?:[ ](?:${I}[şs]yer${I}[ ])?s${I}c${I}l)?`),
  ],
  [
    "staff",
    "Personal",
    "Employee number",
    "STAFF",
    numbered(`personel(?:[ ]s${I}c${I}l)?|employee|staff`),
  ],
  [
    "birthdate",
    "Personal",
    "Date of birth",
    "BIRTHDATE",
    raw`${START}(?:do[ğg]um tar${I}h${I}|date of birth|birth ?date|dob)[ \t.:]{1,4}(?<value>\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}|\d{4}-\d{2}-\d{2})(?!\d)`,
  ],
  [
    "otp",
    "Personal",
    "Verification code",
    "CODE",
    raw`${START}(?:do[ğg]rulama kodu|onay kodu|verification code|otp|p${I}n(?: kodu| code)?)[ \t:=]{1,4}(?<value>\d{4,8})(?!\w)`,
  ],
  [
    "vin",
    "Engineering",
    "Vehicle identification number",
    "VIN",
    raw`${START}(?:[şs]as${I}|chassis|vin)(?:${NUMBER_WORD}|[ :.]{1,3})(?<value>[A-HJ-NPR-Z0-9]{17})(?!\w)`,
  ],
  ["serial", "Engineering", "Serial number", "SERIAL", numbered(`ser${I}|serial`)],
  [
    "imei",
    "Engineering",
    "Device number (IMEI)",
    "IMEI",
    raw`${START}${I}me${I}(?:${NUMBER_WORD}|[ :.]{1,3})(?<value>\d{15})(?!\d)`,
  ],
  ["license", "Engineering", "Licence key", "LICENSE", raw`\b[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3,5}\b`],
  [
    "extension",
    "Messages",
    "Phone extension",
    "EXT",
    raw`${START}(?:dah${I}l${I}|extension|ext)[ \t.:#]{1,4}(?<value>\d{2,6})(?!\w)`,
  ],
  [
    "amount",
    "Finance",
    "Amount (TL, USD, EUR, GBP, AED)",
    "AMOUNT",
    raw`(?:^|[^\w.,₺$€£])(?<value>(?:(?:US)?[$₺€£]|TRY|TL|USD|EUR|GBP|AED)[ ]?${AMOUNT}(?!\w)|${AMOUNT}[ ]?(?:[₺$€£]|(?:TL|TRY|USD|EUR|GBP|AED)(?!\w)|(?:l${I}ra|dolar|dollar|euro|avro|pound|sterl${I}n|d${I}rhem|dirham)[a-zçğıöşü]{0,6}))`,
    false,
  ],
  [
    "phone-international",
    "Personal",
    "International phone number",
    "PHONE",
    raw`(?:^|[^\w+])(?<value>(?:\+|00)(?=[1-9](?:[ .()\-]{0,2}\d){7,14}(?!\d))[1-9]\d{0,2}(?:[ .\-]?\(?\d{1,4}\)?){2,6})(?!\w)`,
  ],
  [
    "phone",
    "Personal",
    "Turkish phone number",
    "PHONE",
    raw`(?:^|[^\w+.])(?<value>(?:(?:(?:\+|00)90[ .-]?\(?0?|\(?0[ .-]?\(?)(?:5\d{2}|[234]\d{2}|8[05]0)|\(?5\d{2})\)?[ .-]?\d{3}[ .-]?\d{2}[ .-]?\d{2})(?!\w)`,
  ],
  [
    "national-id",
    "Personal",
    "Turkish ID number (TCKN)",
    "TCKN",
    raw`(?:^|[^\w.])(?<value>[1-9]\d{9}[02468])(?!\w)`,
  ],
  [
    "plate",
    "Personal",
    "Turkish number plate",
    "PLATE",
    raw`(?:plaka(?:s${I})?(?:[ ]no)?[ :]{1,3}|(?:^|[^\w.\-\/])(?:(?=\d\d[A-Z]{1,3}\d)|(?!\d\d[ -]?(?:${NOT_PLATE})[ -]?\d)))(?<value>(?:0[1-9]|[1-7]\d|8[01])[ -]?(?:${PLATE_LETTER}[ -]?\d{4,5}|${PLATE_LETTER}{2}[ -]?\d{3,4}|${PLATE_LETTER}{3}[ -]?\d{2,3}))(?!\w|[.\-\/:]\w)`,
  ],
  ["ip", "Engineering", "IPv4 address", "IP", raw`\b\d{1,3}(?:\.\d{1,3}){3}\b`],
  ["mac", "Engineering", "MAC address", "MAC", raw`\b[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}\b`, false],
  [
    "ipv6",
    "Engineering",
    "IPv6 address",
    "IPV6",
    raw`(?:^|[^\w:])(?<value>(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}(?::[0-9a-f]{1,4}){1,6})(?![\w:])`,
    false,
  ],
  [
    "host",
    "Engineering",
    "Internal host name",
    "HOST",
    raw`\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|corp|local|example\.com)\b`,
  ],
  [
    "local-host",
    "Engineering",
    "Local network name (.lan, .intranet)",
    "HOST",
    raw`\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,5}\.(?:lan|intra|intranet|home\.arpa)\b`,
  ],
  [
    "arn",
    "Engineering",
    "AWS resource name",
    "ARN",
    raw`\barn:aws[\w-]*:[\w-]+:[\w-]*:\d{0,12}:[^\s"'<>,]+`,
  ],
  [
    "path-user",
    "Engineering",
    "User name in a file path",
    "USER",
    raw`(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)(?<value>[^\s\/\\:"'<>]+)`,
  ],
  [
    "wallet",
    "Finance",
    "Crypto wallet address",
    "WALLET",
    raw`\b(?:0x[0-9a-f]{40}|bc1[a-z0-9]{25,60})\b`,
  ],
  [
    "connection-user",
    "Engineering",
    "User name in connection settings",
    "USER",
    raw`${START}(?:user[ ]?id|uid|username|user|kullan[ıiI]c[ıiI](?:[ ]ad[ıiI])?)[ ]?[=:][ ]?["']?(?<value>[^\s;"',<>]{2,})`,
    false,
  ],
  [
    "uuid",
    "Engineering",
    "UUID",
    "UUID",
    raw`\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b`,
    false,
  ],
  [
    "ticket",
    "Engineering",
    "Ticket number (such as PROJ-1234)",
    "TICKET",
    raw`\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b`,
    false,
  ],
  [
    "coordinates",
    "Engineering",
    "Coordinates",
    "GEO",
    raw`(?:^|[^\w.])(?<value>-?\d{1,2}\.\d{4,8}[ ]?,[ ]?-?\d{1,3}\.\d{4,8})(?![\d.])`,
    false,
  ],
  [
    "greeting",
    "Messages",
    "Name in a greeting (Sayın …, … Bey, … Hanım)",
    "PERSON",
    raw`${START}(?:say[ıiI]n|dear)[ ](?<value>[a-zçğıİöşü]{2,20}(?:[ ][a-zçğıİöşü]{2,20})?)|[a-zçğıİöşü]{2,20}(?=[ ](?:bey|han[ıiI]m)(?![\wçğıöşü]))`,
    false,
  ],
  [
    "names",
    "Business",
    "Customer and project names (write your own)",
    "NAME",
    "Acme|Beta Holding|Mavi Kartal",
    false,
  ],
];

export const DEFAULT_RULES: readonly MaskingRule[] = ROWS.map(
  ([id, , name, kind, pattern, enabled = true]) => ({ id, name, kind, pattern, enabled }),
);

const GROUP_OF = new Map<string, RuleGroup>(ROWS.map(([id, group]) => [id, group]));

/** The heading a rule is shown under; a rule the user added is not a default one. */
export function groupOf(rule: Pick<MaskingRule, "id">): RuleGroup {
  return GROUP_OF.get(rule.id) ?? "My rules";
}
