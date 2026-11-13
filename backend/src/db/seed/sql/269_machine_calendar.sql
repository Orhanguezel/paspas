-- Append-only effective machine calendars; historical business records are untouched.
CREATE TABLE IF NOT EXISTS makine_takvimleri (
 id CHAR(36) PRIMARY KEY, sira BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE, makine_id CHAR(36) NOT NULL,
 gecerli_baslangic DATETIME(3) NOT NULL, gecerli_bitis DATETIME(3) NULL,
 haftalik JSON NOT NULL, kaynak VARCHAR(32) NOT NULL DEFAULT 'yonetici',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX idx_takvim_makine (makine_id, gecerli_baslangic)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS makine_takvim_istisnalari (
 id CHAR(36) PRIMARY KEY, sira BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE, makine_id CHAR(36) NOT NULL,
 baslangic DATE NOT NULL, bitis DATE NOT NULL, vardiyalar JSON NOT NULL,
 saatler JSON NOT NULL, iptal_at DATETIME(3) NULL, aciklama VARCHAR(500) NOT NULL DEFAULT '',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX idx_istisna_makine (makine_id, baslangic, bitis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Preserve the EXACT legacy basis, rather than assign common hours to every machine.
-- Invalid/undefined settings have no intervals and require an administrator selection.
INSERT INTO makine_takvimleri (id,makine_id,gecerli_baslangic,haftalik,kaynak)
SELECT UUID(), m.id, '2000-01-01 00:00:00',
 JSON_OBJECT('legacy24', IF(m.ozel_takvim_aktif=0 AND m.calisir_24_saat=1,TRUE,FALSE),
 'legacyStart',IF(m.ozel_takvim_aktif=1,m.ozel_takvim_baslangic,NULL),
 'legacyEnd',IF(m.ozel_takvim_aktif=1,m.ozel_takvim_bitis,NULL)), 'aktarim'
FROM makineler m WHERE NOT EXISTS(SELECT 1 FROM makine_takvimleri t WHERE t.makine_id=m.id);

-- Existing explicit weekend openings remain visible exceptions even after adopting
-- a weekly pattern. Preserve their exact former hours; never silently cancel them.
INSERT INTO makine_takvim_istisnalari (id,makine_id,baslangic,bitis,vardiyalar,saatler,aciklama)
SELECT UUID(), m.id, w.tarih, w.tarih, JSON_ARRAY(),
 JSON_ARRAY(JSON_OBJECT('start',IF(m.ozel_takvim_aktif=1,m.ozel_takvim_baslangic,'00:00'),
                        'end',IF(m.ozel_takvim_aktif=1,m.ozel_takvim_bitis,'00:00'))),
 'Önceki hafta sonu planından aktarıldı; saatleri kontrol edebilir veya istisnayı kaldırabilirsiniz.'
FROM (
 SELECT makine_id,DATE_ADD(hafta_baslangic, INTERVAL IF(DAYOFWEEK(hafta_baslangic)=1,-1,MOD(14-DAYOFWEEK(hafta_baslangic),7)) DAY) AS tarih FROM hafta_sonu_planlari WHERE cumartesi_calisir=1
 UNION
 SELECT makine_id,DATE_ADD(hafta_baslangic, INTERVAL IF(DAYOFWEEK(hafta_baslangic)=1,0,MOD(14-DAYOFWEEK(hafta_baslangic),7)+1) DAY) AS tarih FROM hafta_sonu_planlari WHERE pazar_calisir=1
) w JOIN makineler m ON (w.makine_id IS NULL OR w.makine_id=m.id)
WHERE (m.ozel_takvim_aktif=0 AND m.calisir_24_saat=1 OR m.ozel_takvim_aktif=1 AND m.ozel_takvim_baslangic IS NOT NULL AND m.ozel_takvim_bitis IS NOT NULL)
AND NOT EXISTS(SELECT 1 FROM makine_takvim_istisnalari e WHERE e.makine_id=m.id AND e.baslangic=w.tarih AND e.bitis=w.tarih)
GROUP BY m.id,w.tarih,m.ozel_takvim_aktif,m.ozel_takvim_baslangic,m.ozel_takvim_bitis;
