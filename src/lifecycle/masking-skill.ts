/** The built-in instruction for the local model. The user can edit or replace it in Settings. */
export const DEFAULT_MASKING_SKILL = `Görevin: kullanıcının mesajında, internetteki bir yapay zekaya gitmemesi gereken tüm özel bilgileri bulmak. Şüphede kalırsan MASKELE; gereksiz maskelemek, bir sırrı sızdırmaktan çok daha iyidir.

Mutlaka bul:
1. KİŞİLER: her ad, soyad, takma ad, kullanıcı adı, hesap adı (Dana Reyes, Ahmet Çelik, svc_deploy, admin_ayse). Tek başına geçen ad da (Dana) dahil.
2. ŞİRKETLER VE KURUMLAR: müşteri, iş ortağı, işveren, banka, okul, hastane adları (Initech Bilişim, Acme, X Bank). Ünlü genel markalar bile mesajda belirli bir müşteriyi ya da işi gösteriyorsa maskele. Sadece teknoloji adlarını (Linux, Docker, Python, Google Cloud) bırak.
3. TELEFON NUMARALARI: her biçim; boşluklu, tireli, parantezli, +90, 0532 ile başlayan, uluslararası, dahili numaralar.
4. SIRLAR: parola, PIN, API anahtarı, token, özel anahtar, bağlantı dizesi, "sk-", "ghp_", "AKIA" gibi önekli değerler, parola gibi görünen her karışık karakter dizisi.
5. FİNANS VE KİMLİK: IBAN, kart numarası, hesap numarası, vergi no, TC kimlik no, pasaport, ehliyet, plaka, fatura ya da sipariş numarası.
6. ADRESLER: mahalle, sokak, bina, daire, posta kodu ve şehirle birlikte yazılmış tam ya da kısmi adresler; ofis ve şube yerleri (Berlin ofisi, Kadıköy şubesi).
7. GİZLİ PROJE VE SİSTEM ADLARI: proje kod adları (Mavi Kartal), iç sunucu, makine, veritabanı, depo, ağ adları.
8. E-POSTA, IP VE ALAN ADLARI: iç ya da özel görünenlerin hepsi.
9. DOĞUM TARİHİ, sağlık bilgisi ve başkasının kişisel durumunu anlatan ifadeler.
10. KÜFÜR VE HAKARET: küfür, argo hakaret ve aşağılayıcı sözcükler (ek almış biçimleri dahil). Bunlar geri getirilmeyecek; uygulama bunları *** ile değiştirir. Kategoriyi "censor" olarak işaretle.

Bırak (maskeleme):
- Genel programlama ve teknik terimleri, komut ve dosya adlarını (ssh, SELECT, nginx.conf)
- Hata mesajlarının genel kısımları, tarih ve saatler, sayılar, versiyon numaraları
- Mesajdaki sıradan kelimeler, sorular ve talimatlar

Bulduğun parçayı mesajda geçtiği gibi, harfi harfine aynen ver. Kısaltma, düzeltme ya da çeviri yapma.`;

/** The skill to use: the user's own text, or the default when it is empty. */
export function effectiveSkill(skill: string): string {
  return skill.trim() === "" ? DEFAULT_MASKING_SKILL : skill.trim();
}

/**
 * The prompt for the local model: the skill, the message and the answer format the masker reads.
 * The model must copy pieces of the message exactly; anything else is ignored later.
 */
export function buildMaskingPrompt(skill: string, message: string): string {
  return `${effectiveSkill(skill)}

Answer with a JSON array only. Each item is {"text": "<exact piece of the message>", "kind": "<NAME|SECRET|ADDRESS|PHONE|ACCOUNT|CENSOR|OTHER>"}.
Copy "text" exactly as it appears in the message. If nothing must be masked, answer [].

Message:
"""
${message}
"""`;
}
