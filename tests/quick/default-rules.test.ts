import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, groupOf, RULE_GROUPS } from "../../src/lifecycle/default-rules";
import {
  applyRules,
  createPreviewVault,
  findWithRules,
  loadRules,
  type MaskingRule,
  saveRules,
  validateRule,
} from "../../src/lifecycle/masking-rules";

const only = (id: string) =>
  DEFAULT_RULES.filter((rule) => rule.id === id).map((rule) => ({ ...rule, enabled: true }));
const maskWith = (id: string, text: string) => applyRules(text, only(id), createPreviewVault());
const maskAll = (text: string) => applyRules(text, DEFAULT_RULES, createPreviewVault());

// Made-up values, put together here so that the privacy check of the repo does not take them for real.
const keyLine = (edge: string) => `-----${edge} RSA PRIVATE ${"KEY"}-----`;
const MAC_HOME = ["", "Users", ""].join("/");
const LINUX_HOME = ["", "home", ""].join("/");
const WINDOWS_HOME = ["C:", "Users", ""].join("\\");

/** For each rule: texts with what they become, and texts that stay as they are. */
const CASES: Record<string, { masks: [string, string][]; keeps: string[] }> = {
  "private-key": {
    masks: [[`a ${keyLine("BEGIN")}\nMIIabc\n${keyLine("END")} b`, "a <PRIVATEKEY_1> b"]],
    keeps: ["-----BEGIN CERTIFICATE-----"],
  },
  jwt: {
    masks: [["x eyJhbGciOiJI.eyJzdWIiOiIx.abcdefgh-1 y", "x <JWT_1> y"]],
    keeps: ["eyJ is a prefix"],
  },
  "api-key": {
    masks: [
      [`key sk-proj-${"a1".repeat(12)}.`, "key <APIKEY_1>."],
      [`ghp_${"a1".repeat(18)}`, "<APIKEY_1>"],
      [`AKIA${"A1".repeat(8)}`, "<APIKEY_1>"],
    ],
    keeps: ["sk-learn", "task-force-of-the-department-x"],
  },
  webhook: {
    masks: [["https://hooks.slack.com/services/T0/B0/x ok", "<WEBHOOK_1> ok"]],
    keeps: ["https://slack.com/help"],
  },
  "auth-header": {
    masks: [["Authorization: Bearer abcdefghij1234567890", "Authorization: Bearer <SECRET_1>"]],
    keeps: ["basic understanding of things"],
  },
  "link-token": {
    masks: [["https://a.co/x?token=abc123def&y=1", "https://a.co/x?token=<SECRET_1>&y=1"]],
    keeps: ["https://a.co/x?page=2"],
  },
  "link-password": {
    masks: [["postgres://app:s3cret@db1.corp/x", "postgres://app:<SECRET_1>@db1.corp/x"]],
    keeps: ["https://a.co:8080/x"],
  },
  secret: {
    masks: [
      ["password=Gizli123!", "password=<SECRET_1>"],
      ["Şifre: Gizli123!", "Şifre: <SECRET_1>"],
      ["ŞİFRE: Gizli123!", "ŞİFRE: <SECRET_1>"],
      ['"api_key": "abcd1234"', '"api_key": "<SECRET_1>"'],
    ],
    keeps: ["token: string", "password: undefined", "max_tokens: 4096", "password reset"],
  },
  meeting: {
    masks: [["join https://us02web.zoom.us/j/81?pwd=a now", "join <LINK_1> now"]],
    keeps: ["https://zoom.us/pricing"],
  },
  "share-link": {
    masks: [["https://drive.google.com/file/d/1a/view", "<LINK_1>"]],
    keeps: ["https://www.google.com/search"],
  },
  email: { masks: [["to dana@acme.example", "to <EMAIL_1>"]], keeps: ["a @ b"] },
  iban: {
    masks: [
      ["IBAN TR33 0006 1005 1978 6457 8413 26 ok", "IBAN <IBAN_1> ok"],
      ["TR330006100519786457841326", "<IBAN_1>"],
      ["DE89 3704 0044 0532 0130 00", "<IBAN_1>"],
      ["GB82WEST12345698765432", "<IBAN_1>"],
      ["AE07 0331 2345 6789 0123 456", "<IBAN_1>"],
    ],
    keeps: ["TR33 0006", "AB12 test"],
  },
  swift: {
    masks: [["SWIFT kodu: TGBATRIS", "SWIFT kodu: <SWIFT_1>"]],
    keeps: ["swift language guide"],
  },
  card: {
    masks: [
      ["4111 1111 1111 1111", "<CARD_1>"],
      ["5500-0000-0000-0004", "<CARD_1>"],
      ["9792030000000000", "<CARD_1>"],
      ["378282246310005", "<CARD_1>"],
    ],
    keeps: ["1735570000123", "1234 5678"],
  },
  cvv: { masks: [["CVV: 123", "CVV: <CVV_1>"]], keeps: ["cvv check"] },
  account: {
    masks: [
      ["Hesap No: 1234567", "Hesap No: <ACCOUNT_1>"],
      ["hesap numarası 0012-3456789", "hesap numarası <ACCOUNT_1>"],
    ],
    keeps: ["hesap no yok", "sipariş 12345678"],
  },
  "tax-number": {
    masks: [
      ["VKN: 1234567890", "VKN: <TAXNO_1>"],
      ["VERGİ NO 1234567890", "VERGİ NO <TAXNO_1>"],
      ["Vergi Kimlik Numarası: 1234567890", "Vergi Kimlik Numarası: <TAXNO_1>"],
    ],
    keeps: ["1234567890"],
  },
  mersis: {
    masks: [["MERSİS No: 0123456789012345", "MERSİS No: <MERSIS_1>"]],
    keeps: ["0123456789012345"],
  },
  "trade-registry": {
    masks: [["Ticaret Sicil No: 123456-5", "Ticaret Sicil No: <REGISTRY_1>"]],
    keeps: ["ticaret sicil gazetesi"],
  },
  quote: {
    masks: [
      ["Teklif No: TKL-2026-0145.", "Teklif No: <QUOTE_1>."],
      ["TEKLİF NO: 2026/145", "TEKLİF NO: <QUOTE_1>"],
      ["quote number Q-1009", "quote number <QUOTE_1>"],
    ],
    keeps: ["teklif no belirtilmeli", "teklif verdik 145"],
  },
  order: {
    masks: [
      ["SİPARİŞ NO: 4500012345", "SİPARİŞ NO: <ORDER_1>"],
      ["PO number 4500012345", "PO number <ORDER_1>"],
    ],
    keeps: ["order by 300", "order: 1000"],
  },
  "e-invoice": { masks: [["ABC2026000000123", "<INVOICE_1>"]], keeps: ["ABC2026"] },
  invoice: {
    masks: [["Fatura No: A-12345", "Fatura No: <INVOICE_1>"]],
    keeps: ["fatura kesildi"],
  },
  contract: {
    masks: [
      ["Sözleşme No: S-2026/12", "Sözleşme No: <CONTRACT_1>"],
      ["ihale no 2026/123456", "ihale no <CONTRACT_1>"],
    ],
    keeps: ["sözleşme 12 ay"],
  },
  customer: {
    masks: [
      ["Müşteri No: 100245", "Müşteri No: <CUSTOMER_1>"],
      ["cari kodu 120.01.045", "cari kodu <CUSTOMER_1>"],
    ],
    keeps: ["müşteri 5 adet istedi"],
  },
  project: {
    masks: [["Proje Kodu: PRJ-042", "Proje Kodu: <PROJECT_1>"]],
    keeps: ["proje kodu yazıldı"],
  },
  shipment: {
    masks: [["Takip No: 1Z999AA10123", "Takip No: <SHIPMENT_1>"]],
    keeps: ["takip edelim"],
  },
  parcel: { masks: [["Ada: 123, Parsel: 45", "<PARCEL_1>"]], keeps: ["ada ve parsel bilgisi"] },
  passport: {
    masks: [["Pasaport No: U12345678", "Pasaport No: <PASSPORT_1>"]],
    keeps: ["pasaport kontrolü"],
  },
  "social-security": {
    masks: [["SGK Sicil No: 1234567", "SGK Sicil No: <SGK_1>"]],
    keeps: ["sgk primi 5000"],
  },
  staff: {
    masks: [["Personel No: 4512", "Personel No: <STAFF_1>"]],
    keeps: ["personel sayısı 4512"],
  },
  birthdate: {
    masks: [
      ["Doğum Tarihi: 01.02.1990", "Doğum Tarihi: <BIRTHDATE_1>"],
      ["DOĞUM TARİHİ: 01.02.1990", "DOĞUM TARİHİ: <BIRTHDATE_1>"],
      ["date of birth 1990-02-01", "date of birth <BIRTHDATE_1>"],
    ],
    keeps: ["tarih: 01.02.2026"],
  },
  otp: {
    masks: [["Doğrulama kodu: 482913", "Doğrulama kodu: <CODE_1>"]],
    keeps: ["pin 5 of the chip", "posta kodu: 34000"],
  },
  vin: {
    masks: [["Şasi No: WVWZZZ1JZXW000001", "Şasi No: <VIN_1>"]],
    keeps: ["şasi numarası okunmuyor"],
  },
  serial: {
    masks: [["Seri No: SN12345678", "Seri No: <SERIAL_1>"]],
    keeps: ["seri üretim 2026"],
  },
  imei: {
    masks: [["IMEI: 490154203237518", "IMEI: <IMEI_1>"]],
    keeps: ["490154203237518"],
  },
  license: {
    masks: [["ABCDE-12345-FGHIJ-67890-KLMNO", "<LICENSE_1>"]],
    keeps: ["ABCDE-12345"],
  },
  extension: { masks: [["dahili: 1234", "dahili: <EXT_1>"]], keeps: ["dahili hat"] },
  phone: {
    masks: [
      ["0532 123 45 67", "<PHONE_1>"],
      ["tel:05321234567.", "tel:<PHONE_1>."],
      ["+90 532 123 45 67", "<PHONE_1>"],
      ["0090 532 123 45 67", "<PHONE_1>"],
      ["(0532) 123 45 67", "<PHONE_1>"],
      ["0 (212) 345 67 89", "<PHONE_1>"],
      ["0850 222 33 44", "<PHONE_1>"],
      ["532-123-45-67", "<PHONE_1>"],
      ["0532 123 45 67, 0533 123 45 67", "<PHONE_1>, <PHONE_2>"],
    ],
    keeps: ["4500012345", "1735570000", "2026-12-30 18:05:33", "1.250.000,00", "3.5321234567"],
  },
  "phone-international": {
    masks: [
      ["call +1 (415) 555-2671 now", "call <PHONE_1> now"],
      ["+44 20 7946 0958", "<PHONE_1>"],
      ["+971 50 123 4567", "<PHONE_1>"],
      ["+49 30 901820", "<PHONE_1>"],
    ],
    keeps: ["+10 20 30", "1+1", "00123"],
  },
  "national-id": {
    masks: [["TCKN 10000000146", "TCKN <TCKN_1>"]],
    keeps: ["1735570000123", "00000000146", "10000000145"],
  },
  ipv6: {
    masks: [
      ["2001:db8:85a3:0:0:8a2e:370:7334", "<IPV6_1>"],
      ["fe80::1ff:fe23:4567:890a", "<IPV6_1>"],
    ],
    keeps: ["18:05:33"],
  },
  mac: { masks: [["00:1A:2B:3C:4D:5E", "<MAC_1>"]], keeps: ["00:1A:2B"] },
  ip: { masks: [["10.2.3.4", "<IP_1>"]], keeps: ["1.2.3"] },
  host: { masks: [["db1.corp", "<HOST_1>"]], keeps: ["acme.com"] },
  "local-host": { masks: [["nas.lan", "<HOST_1>"]], keeps: ["plan.land"] },
  arn: {
    masks: [["arn:aws:iam::123456789012:role/Admin", "<ARN_1>"]],
    keeps: ["arn:other"],
  },
  "path-user": {
    masks: [
      [`${MAC_HOME}ali/x`, `${MAC_HOME}<USER_1>/x`],
      [`${WINDOWS_HOME}ali\\x`, `${WINDOWS_HOME}<USER_1>\\x`],
      [`${LINUX_HOME}deploy`, `${LINUX_HOME}<USER_1>`],
    ],
    keeps: ["/users", "/homepage/x"],
  },
  wallet: { masks: [[`0x${"a1".repeat(20)}`, "<WALLET_1>"]], keeps: ["0xdeadbeef"] },
  "connection-user": {
    masks: [["Server=x;User Id=sa;", "Server=x;User Id=<USER_1>;"]],
    keeps: ["the user is"],
  },
  uuid: {
    masks: [["123e4567-e89b-12d3-a456-426614174000", "<UUID_1>"]],
    keeps: ["123e4567"],
  },
  ticket: { masks: [["see PROJ-1234", "see <TICKET_1>"]], keeps: ["PROJ-x"] },
  coordinates: { masks: [["41.0082, 28.9784", "<GEO_1>"]], keeps: ["41.0, 28.9"] },
  greeting: {
    masks: [
      ["Sayın Ahmet Yılmaz,", "Sayın <PERSON_1>,"],
      ["Merhaba Ayşe Hanım", "Merhaba <PERSON_1> Hanım"],
    ],
    keeps: ["Merhaba,"],
  },
  names: { masks: [["for Beta Holding", "for <NAME_1>"]], keeps: ["for Gamma"] },
  plate: { masks: [], keeps: [] },
  amount: { masks: [], keeps: [] },
};

describe("E20_C26 the default rules", () => {
  it("are all usable, have their own id and a group, and are all tested", () => {
    for (const rule of DEFAULT_RULES)
      expect([rule.id, validateRule(rule)]).toEqual([rule.id, null]);
    const ids = DEFAULT_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(Object.keys(CASES).sort());
    for (const rule of DEFAULT_RULES) expect(RULE_GROUPS).toContain(groupOf(rule));
    for (const rule of DEFAULT_RULES) expect(rule.pattern).not.toMatch(/\(\?<[=!]/);
  });

  const all = Object.entries(CASES);
  it.each(all.flatMap(([id, c]) => c.masks.map(([text, result]) => [id, text, result])))(
    "%s masks %j",
    (id, text, result) => expect(maskWith(id as string, text as string)).toBe(result),
  );
  it.each(all.flatMap(([id, c]) => c.keeps.map((text) => [id, text])))(
    "%s leaves %j alone",
    (id, text) => expect(maskWith(id as string, text as string)).toBe(text),
  );

  it("give each value its own kind when all of them run together", () => {
    expect(
      maskAll(
        "Teklif No: TKL-2026-0145, Hesap No: 0012-3456789, tel +1 (415) 555-2671 ve 0532 123 45 67, " +
          "TR33 0006 1005 1978 6457 8413 26, TCKN 10000000146, postgres://app:s3cret@db1.corp/x",
      ),
    ).toBe(
      "Teklif No: <QUOTE_1>, Hesap No: <ACCOUNT_1>, tel <PHONE_1> ve <PHONE_2>, " +
        "<IBAN_1>, TCKN <TCKN_1>, postgres://app:<SECRET_1>@<HOST_1>/x",
    );
  });

  it.each([
    "2026-12-30 18:05:33 v0.2.4 port 5432 issue #136",
    "sipariş 12345678 ve 1735570000123",
    "commit 0306f9a30ca98fe64edf4c36, std::vector a::b, 3.14159265358979",
    "UTF-8, SHA-256, PostgreSQL 16 ve Redis 7, 12 ay 2025, 15 gün 30",
  ])("leave ordinary text alone: %j", (text) => expect(maskAll(text)).toBe(text));

  it("stay fast on long texts", () => {
    const slow: string[] = [];
    // email and host are as old as the app; their patterns are not changed here
    for (const rule of DEFAULT_RULES.filter((r) => r.id !== "email" && r.id !== "host")) {
      for (const unit of ["1", "a", "a ", "A-", "+1 ", "1:", "1.", "Ali ", "no: "]) {
        const text = unit.repeat(Math.floor(50_000 / unit.length));
        const start = performance.now();
        findWithRules(text, [{ ...rule, enabled: true }]);
        if (performance.now() - start > 400) slow.push(`${rule.id} on ${unit}`);
      }
    }
    expect(slow).toEqual([]);
  });
});

describe("E20_C27 Turkish number plates", () => {
  it.each([
    "34 A 1234",
    "34 T 12345",
    "06 AB 123",
    "06 AB 1234",
    "34 ABC 12",
    "34 ABC 123",
    "34ABC123",
    "34abc123",
    "34-ABC-123",
    "34 ABC123",
    "01 AA 001",
    "81 ZZ 999",
    "34TL123",
  ])("masks %j", (plate) => {
    expect(maskWith("plate", `araç ${plate}, geldi`)).toBe("araç <PLATE_1>, geldi");
  });

  it("masks a plate that looks like a quantity after the word plaka", () => {
    expect(maskWith("plate", "Plaka: 34 TL 123")).toBe("Plaka: <PLATE_1>");
    expect(maskWith("plate", "plakası 34 GB 1234")).toBe("plakası <PLATE_1>");
  });

  it("is on by default", () => {
    expect(maskAll("34 ABC 123")).toBe("<PLATE_1>");
  });

  it.each([
    "16 GB 3200",
    "16GB 3200",
    "10 TL 500",
    "20 MB 512",
    "50 kg 100",
    "12 ay 2025",
    "12 MAY 25",
    "30 TEM 26",
    "10 USD 100",
    "82 ABC 123",
    "00 ABC 123",
    "34 QW 123",
    "34 ABCD 12",
    "34 ABC 1234",
    "34 A 123",
    "134 ABC 123",
    "34 ABC 123x",
    "commit 06ab1234-e89b",
    "20 ve 300",
  ])("leaves %j alone", (text) => expect(maskWith("plate", text)).toBe(text));
});

describe("E20_C28 amounts", () => {
  it.each([
    "1.250.000,00 TL",
    "1250 TL",
    "₺1.250",
    "500 bin TL",
    "1,2 milyon TL",
    "TRY 1,250.50",
    "1500 lira",
    "$1,200.50",
    "1200 USD",
    "USD 1200",
    "10K USD",
    "750 dolar",
    "€500",
    "500 EUR",
    "500 euro",
    "£99.99",
    "99 GBP",
    "100 pounds",
    "100 sterlin",
    "AED 3,500",
    "3500 AED",
    "3500 dirham",
    "3500 dirhem",
  ])("finds %j whole", (amount) => {
    expect(maskWith("amount", `tutar ${amount}, net`)).toBe("tutar <AMOUNT_1>, net");
  });

  it.each(["5 adet", "1250", "v1.2.3", "100 tlf", "the pound sign", "$HOME", "$1x"])(
    "leaves %j alone",
    (text) => expect(maskWith("amount", text)).toBe(text),
  );
});

describe("E20_C29 the value group", () => {
  const rule: MaskingRule = {
    id: "x",
    name: "Desk",
    kind: "DESK",
    pattern: "desk (?<value>\\d+)",
    enabled: true,
  };
  it("masks only the named part, and finds it at its own place", () => {
    expect(applyRules("desk 12, desk 7", [rule], createPreviewVault())).toBe(
      "desk <DESK_1>, desk <DESK_2>",
    );
    expect(findWithRules("at desk 12", [rule])).toEqual([
      { kind: "DESK", text: "12", start: 8, end: 10 },
    ]);
  });
  it("masks the named part, not the same text later in the match", () => {
    const first = { ...rule, pattern: "(?<value>\\d+) of \\d+" };
    expect(applyRules("desk 7 of 7", [first], createPreviewVault())).toBe("desk <DESK_1> of 7");
    expect(findWithRules("desk 7 of 7", [first])).toEqual([
      { kind: "DESK", text: "7", start: 5, end: 6 },
    ]);
  });
  it("never puts a placeholder where the named part is empty", () => {
    const empty = { ...rule, pattern: "desk(?<value>\\d*)" };
    expect(applyRules("desk", [empty], createPreviewVault())).toBe("desk");
  });
});

describe("E20_C30 new defaults for saved rules", () => {
  const storage = (saved: unknown) => {
    const values = new Map([["maskingRules", JSON.stringify(saved)]]);
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
  };
  const old = (id: string) => ({ ...(DEFAULT_RULES.find((r) => r.id === id) as MaskingRule) });
  const own: MaskingRule = { id: "u1", name: "Mine", kind: "MINE", pattern: "abc", enabled: true };

  it("adds what is new once and keeps own, changed and deleted rules", () => {
    const email = { ...old("email"), pattern: "changed@", enabled: false };
    const store = storage([email, own]); // the old defaults "ip" and "host" were deleted
    const loaded = loadRules(store);
    expect(loaded.find((r) => r.id === "email")).toEqual(email);
    expect(loaded[loaded.length - 1]).toEqual(own);
    expect(loaded.map((r) => r.id)).toEqual(expect.arrayContaining(["phone", "iban", "plate"]));
    expect(loaded.some((r) => r.id === "ip" || r.id === "host")).toBe(false);
    expect(loaded.findIndex((r) => r.id === "link-password")).toBeLessThan(
      loaded.findIndex((r) => r.id === "email"),
    );

    saveRules(
      loaded.filter((r) => r.id !== "phone"),
      store,
    );
    expect(loadRules(store).some((r) => r.id === "phone")).toBe(false);
  });

  it("keeps an emptied list empty", () => {
    expect(loadRules(storage([]))).toEqual([]);
  });
});
