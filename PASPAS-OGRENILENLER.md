# Paspas — Öğrenilenler

Tekrar kullanılabilir, kanıtlı bulgular. Her madde: tarih, kaynak, kanıt.

## Kurtarma dalı birleştirme yöntemi (2026-12-15, kurtarma/ana-dizin-20261215)

- Anlık görüntü dalını dosya dosya üç yönlü sınıfla: `taban` (kurtarmanın atası),
  `kurtarma`, `origin/main`. Blob kimliği karşılaştırması yeterli:
  kurtarma = main → zaten main'de; main = taban → yalnız kurtarmada; ikisi de farklı → çakışma.
- "Yalnız kurtarmada" görünen dosya main'de olmasa da başka bir dalda daha yeni olabilir.
  Kurtarma blob'unu `git log <dal> -- <dosya>` geçmişinde ara; bulunursa eski taslaktır.
  Bulunmazsa eklenen satırları dalın güncel dosyasında ara (`grep -xF`).
  Kanıt: ana dizindeki 51 kod dosyasının 46'sı `codex/paspas-crm-gumruk-20261210` geçmişinde
  birebir bulundu, kalan 5'i aynı dalda evrilmiş haliyle var (ana dizin mtime 2026-11-30, dal 2026-12-09).
- `scripts/ops/promats-desk-api.cjs` (`--thread-status`) daha yeni hali `desk/20261213-paspas-durum`
  (43b2acff), `scripts/deploy/build-release-artifact.sh` izin düzeltmesi 3351834a ile codex hattında.

## Fresh seed zinciri `web_promats_languages` olmadan kırılıyordu (2026-12-15)

- `237_v1_promats_web_catalog_20260814.sql` `language_id=1` ile FK kuruyor; dil satırlarını hiçbir
  seed eklemiyordu → `db:seed:*:fresh` ER_NO_REFERENCED_ROW_2 ile duruyordu. Düzeltme:
  `218_v1_web_promats_content.sql` içinde canlı tabloyla aynı iki satır (`INSERT IGNORE`).
- Belirti: test DB eski şemada kalır, birim testleri `Unknown column 'ozel_takvim_aktif'` / `'alt_grup'` ile düşer.
  Çözüm ALTER değil, test DB'yi seed'den sıfırdan kurmak.

## Sevkiyat hareketi miktarı pozitiftir (2026-12-15)

- 053016ed (2026-07-20, V20/R4): `hareketler.miktar` daima pozitif, yön `hareket_tipi`'nde.
  Rev4'teki "sevkiyat -100" kararı bununla geçersiz. Gerçek veri entegrasyon testleri
  (`sevkiyat.real`, `erp_cross_flow.real`) hâlâ negatif bekliyordu; güncellendi.

## Worktree'de test çalıştırma (2026-12-15)

- Backend testleri `JWT_SECRET`/`COOKIE_SECRET` ister (fail-closed). Worktree'de `.env` yok;
  testler tek kullanımlık `openssl rand -hex 40` değerleri ve yerel `.env.test`'teki `DB_NAME` ile koşar.
- Kesilen `bun install` paketi yarım bırakabilir (`node_modules/next` 29/57 dosya → `next/router` bulunamadı).
  O paketin dizinini silip `bun install --frozen-lockfile` tekrar çalıştır.

## CRM Excel içe aktarma sütun etiketi sınırı (2026-12-23, a091a2fc / cdfc8ec0)

- Excel önizlemesinde üretilen sütun etiketleri (`importHeaders`), ayırt edici sütun eki ve tekrar sayacı dahil `MAX_IMPORT_HEADER` (255) sınırında kalmalı ve dosyadaki gerçek sütun başlıklarını gölgelememeli.
- Kanıt: `backend/src/modules/crm-enrichment/__tests__/enrichment.test.ts` içindeki gerçek başlık çakışması ve 255+ karakterli başlık testleri düzeltme öncesinde başarısız oldu; `import-headers.ts` ve `import-file.ts` sonrası `LC_ALL=C` ve `LANG=tr_TR.UTF-8` altında 15/15 geçti.
