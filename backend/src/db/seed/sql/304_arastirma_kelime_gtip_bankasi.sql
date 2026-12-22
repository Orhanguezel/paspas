CREATE TABLE IF NOT EXISTS arastirma_kelime_bankasi (
  id CHAR(36) NOT NULL,
  kelime_id VARCHAR(64) NOT NULL,
  urun_grubu VARCHAR(100) NOT NULL,
  dil VARCHAR(64) NOT NULL DEFAULT 'TR',
  kelime VARCHAR(255) NOT NULL,
  kelime_norm VARCHAR(255) NOT NULL,
  sinif ENUM('olumlu','kosullu','yakin','eleme') NOT NULL DEFAULT 'olumlu',
  oncelik VARCHAR(32) NOT NULL DEFAULT 'orta',
  alt_grup VARCHAR(120) NOT NULL DEFAULT '',
  eslesme_kurali TEXT NOT NULL,
  kaynak_durum VARCHAR(160) NOT NULL DEFAULT '',
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_by CHAR(36) NULL,
  updated_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_arastirma_kelime_grup_dil_norm (urun_grubu, dil, kelime_norm),
  KEY idx_arastirma_kelime_id (kelime_id),
  KEY idx_arastirma_kelime_filtre (urun_grubu, aktif, sinif, dil),
  KEY idx_arastirma_kelime_oncelik (oncelik, aktif)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS arastirma_gtip_stratejileri (
  id CHAR(36) NOT NULL,
  urun_grubu VARCHAR(100) NOT NULL,
  birincil_yontem ENUM('kelime','gtip','birlikte') NOT NULL DEFAULT 'kelime',
  birincil_hs_json JSON NOT NULL,
  ikincil_hs_json JSON NOT NULL,
  baglam_terimleri_json JSON NOT NULL,
  eleme_terimleri_json JSON NOT NULL,
  notlar TEXT NOT NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  updated_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_arastirma_gtip_urun_grubu (urun_grubu)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO arastirma_gtip_stratejileri
  (id, urun_grubu, birincil_yontem, birincil_hs_json, ikincil_hs_json, baglam_terimleri_json, eleme_terimleri_json, notlar, aktif)
VALUES
  (
    'a1000001-0000-4000-8000-000000000001',
    'Promats',
    'kelime',
    JSON_ARRAY('392690', '392690979029'),
    JSON_ARRAY('401691', '57033999'),
    JSON_ARRAY('oto', 'araç', 'arac', 'otomobil', 'car', 'auto', 'automotive', 'vehicle', 'kfahrzeug', 'kfz', 'autovehicule', 'voiture'),
    JSON_ARRAY('banyo paspası', 'banyo paspasi', 'bath mat', 'door mat', 'kapı paspası', 'kapi paspasi', 'yoga mat', 'mouse pad', 'welcome mat', 'mutfak paspası', 'shower mat'),
    'Paspas: anahtar kelime birincil, HS 392690 destekleyici (3926.90.97.90.29). Araştırma kuralıdır, gümrük beyanı sınıflandırmasını otomatik değiştirmez.',
    1
  ),
  (
    'a1000001-0000-4000-8000-000000000002',
    'Mefatech',
    'gtip',
    JSON_ARRAY('731520'),
    JSON_ARRAY('731589'),
    JSON_ARRAY('araç', 'arac', 'oto', 'kar', 'patinaj', 'lastik', 'snow', 'tire', 'tyre', 'skid', 'auto', 'car', 'vehicle', 'schnee', 'neige', 'zapada', 'catene da neve'),
    JSON_ARRAY('sanayi zinciri', 'çekme zinciri', 'cekme zinciri', 'kaldırma zinciri', 'kaldirma zinciri', 'industrial chain', 'lifting chain', 'hoist chain', 'anchor chain', 'bisiklet zinciri', 'bicycle chain', 'saw chain', 'testere zinciri', 'conveyor chain', 'konveyör zinciri'),
    'Metal kar zinciri: HS 731520 birincil + araç/kar/patinaj bağlamı; sanayi/çekme/kaldırma zincirleri elenir. Araştırma kuralıdır.',
    1
  ),
  (
    'a1000001-0000-4000-8000-000000000003',
    'SmartPalet',
    'kelime',
    JSON_ARRAY(),
    JSON_ARRAY(),
    JSON_ARRAY('SmartPalet', 'lastik', 'tekerlek', 'kar', 'buz', 'patinaj', 'çekiş', 'cekis', 'tire', 'tyre', 'wheel', 'snow', 'ice', 'traction', 'anti-skid', 'anti-slip', 'anvelope', 'opony', 'Reifen', 'Schnee', 'pneus', 'neige', 'pneumatici', 'neve', 'neumáticos', 'nieve', 'pneus', 'antiderrapante', 'шин', 'колеса'),
    JSON_ARRAY('snowmobile tracks', 'excavator tracks', 'warehouse pallets', 'plastic shipping pallets', 'pallet jack', 'shoe ice grips', 'ice cleats for shoes', 'ekskavatör paleti', 'depo paleti', 'nakliye paleti', 'plastik taşıma paleti', 'ayakkabı kar zinciri', 'logistics pallet', 'euro pallet', 'heavy duty pallet', 'composite shipping pallet', 'lojistik paleti', 'ahşap palet', 'wooden pallet', 'forklift pallet', 'depo lojistiği'),
    'SmartPalet: araç lastiğine bağlanan, kar/buzda patinajı azaltan mekanik çekiş cihazı. Anahtar kelime birincil; montaj biçimi, kullanım amacı ve malzeme teyit edilir. Metal patinaj zinciri, kar çorabı ve lastik altı çekiş levhalarıyla eşitlenmez. HS/GTİP teyit bekliyor. Araştırma kuralıdır.',
    1
  ),
  (
    'a1000001-0000-4000-8000-000000000004',
    'Wogen',
    'birlikte',
    JSON_ARRAY('420212', '871410'),
    JSON_ARRAY('420292', '392690', '420239'),
    JSON_ARRAY('motosiklet', 'moto', 'motorcycle', 'motorbike', 'scooter', 'topcase', 'top case', 'top box', 'topbox', 'arka bagaj', 'arka çanta', 'arka canta', 'motor çantası', 'motor cantasi', 'bauletto', 'baul moto', 'motorrad koffer', 'rear trunk'),
    JSON_ARRAY('valiz', 'bavul', 'suitcase', 'luggage', 'trolley', 'el çantası', 'el cantasi', 'handbag', 'sırt çantası', 'sirt cantasi', 'backpack', 'okul çantası', 'school bag', 'giyim', 'apparel', 'garment', 'laptop bag', 'evrak çantası', 'briefcase', 'kozmetik çanta', 'cosmetic bag'),
    'Wogen: HS 420212 ve 871410 birlikte değerlendirilir; 420292, 392690 ve 420239 ikincil. Yalnız gerçek motosiklet topcase/arka bagaj eşleşmesi kabul edilir; sıradan valiz ve çantalar elenir.',
    1
  ),
  (
    'a1000001-0000-4000-8000-000000000005',
    'Ortak B2B',
    'kelime',
    JSON_ARRAY(),
    JSON_ARRAY(),
    JSON_ARRAY(),
    JSON_ARRAY(),
    'Ortak B2B distribütör/ithalatçı/toptancı arama terimleri. Araştırma kuralıdır.',
    1
  );
