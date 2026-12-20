# Mushaf satır tablosu

`src/data/mushaf.txt` içindeki sure satırlarının son alanı, her satırdaki kelime sayısıdır (bkz. `src/lib/layout.ts`).
Metin, yazı tipi ya da `LINE_EM` değişirse yeniden hesaplanmalıdır; uyuşmazsa sayfa "satır tablosu metinle uyuşmuyor" hatası verir.

1. Tarayıcıda `/mushaf` açıkken her kelimenin genişliği Noto Sans Arabic ile 100px'te ölçülür (boşluk 26, ayet madalyonu 153).
2. `node scripts/satirlar.mjs olculer.json` satırları, kelime araları en dengeli olacak biçimde böler ve dosyaya yazar.
   `olculer.json`: `{ "space": 26, "widths": { "kelime": genişlik } }`
