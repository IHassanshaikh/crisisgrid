-- ============================================================
-- CrisisGrid — demo seed (idempotent)
--
-- REAL:      district names, provinces/states, census populations and
--            approximate district-headquarters coordinates.
--            Pakistan: PBS Census 2023. India: Census of India 2011
--            (latest published district census; 2011 boundaries).
-- SIMULATED: every incident, every facility name/status/capacity and the
--            vulnerability index (0–10). Facilities are plausible stand-ins,
--            not real institutions, and carry "synthetic": true.
--
-- Verification times are relative to when the seed runs, so data goes
-- stale after 24 hours. Run `pnpm db:reset` before a demo.
-- ============================================================
PRAGMA foreign_keys = ON;

-- ---- Districts ---------------------------------------------------------
INSERT OR IGNORE INTO districts (id, country_code, admin_level_1, name, authority_body, population, population_source, vulnerability_index, centroid_lat, centroid_lon) VALUES
-- Karachi Division, Sindh (Census 2023)
('pk-karachi-central', 'PK','Sindh','Karachi Central',  'PDMA Sindh', 3822325, 'PBS Census 2023', 7.4, 24.940, 67.045),
('pk-karachi-east',    'PK','Sindh','Karachi East',     'PDMA Sindh', 3950031, 'PBS Census 2023', 7.0, 24.905, 67.100),
('pk-karachi-south',   'PK','Sindh','Karachi South',    'PDMA Sindh', 2329764, 'PBS Census 2023', 8.6, 24.860, 67.010),
('pk-karachi-west',    'PK','Sindh','Karachi West',     'PDMA Sindh', 2679380, 'PBS Census 2023', 8.9, 24.945, 66.990),
('pk-keamari',         'PK','Sindh','Keamari',          'PDMA Sindh', 2068451, 'PBS Census 2023', 8.4, 24.885, 66.930),
('pk-korangi',         'PK','Sindh','Korangi',          'PDMA Sindh', 3128971, 'PBS Census 2023', 8.2, 24.840, 67.135),
('pk-malir',           'PK','Sindh','Malir',            'PDMA Sindh', 2432248, 'PBS Census 2023', 7.8, 24.950, 67.210),
-- Upper Sindh, Indus right bank (Census 2023)
('pk-dadu',            'PK','Sindh','Dadu',             'PDMA Sindh', 1742320, 'PBS Census 2023', 9.1, 26.731, 67.776),
('pk-larkana',         'PK','Sindh','Larkana',          'PDMA Sindh', 1784453, 'PBS Census 2023', 8.3, 27.559, 68.212),
('pk-qambar',          'PK','Sindh','Qambar Shahdadkot','PDMA Sindh', 1514869, 'PBS Census 2023', 8.7, 27.587, 68.001),
('pk-jamshoro',        'PK','Sindh','Jamshoro',         'PDMA Sindh', 1117308, 'PBS Census 2023', 7.6, 25.430, 68.280),
('pk-jacobabad',       'PK','Sindh','Jacobabad',        'PDMA Sindh', 1174097, 'PBS Census 2023', 9.4, 28.282, 68.438),
-- Western Rajasthan (Census 2011)
('in-jaipur',          'IN','Rajasthan','Jaipur',       'SDMA Rajasthan', 6626178, 'Census of India 2011', 7.2, 26.912, 75.787),
('in-jodhpur',         'IN','Rajasthan','Jodhpur',      'SDMA Rajasthan', 3687165, 'Census of India 2011', 7.8, 26.238, 73.024),
('in-barmer',          'IN','Rajasthan','Barmer',       'SDMA Rajasthan', 2603751, 'Census of India 2011', 8.9, 25.746, 71.392),
('in-bikaner',         'IN','Rajasthan','Bikaner',      'SDMA Rajasthan', 2363937, 'Census of India 2011', 8.4, 28.022, 73.312),
('in-churu',           'IN','Rajasthan','Churu',        'SDMA Rajasthan', 2039547, 'Census of India 2011', 8.6, 28.297, 74.965),
-- Coastal Odisha (Census 2011)
('in-puri',            'IN','Odisha','Puri',            'OSDMA Odisha', 1698730, 'Census of India 2011', 8.8, 19.813, 85.831),
('in-khordha',         'IN','Odisha','Khordha',         'OSDMA Odisha', 2251673, 'Census of India 2011', 6.9, 20.296, 85.825),
('in-cuttack',         'IN','Odisha','Cuttack',         'OSDMA Odisha', 2624470, 'Census of India 2011', 7.1, 20.462, 85.883),
('in-jagatsinghpur',   'IN','Odisha','Jagatsinghpur',   'OSDMA Odisha', 1136971, 'Census of India 2011', 8.5, 20.258, 86.171),
('in-ganjam',          'IN','Odisha','Ganjam',          'OSDMA Odisha', 3529031, 'Census of India 2011', 8.0, 19.315, 84.793);

-- ---- Incidents (all simulated drills) ----------------------------------
INSERT OR IGNORE INTO incidents (id, country_code, admin_level_1, title, hazard_type, severity, source, lat, lon, impact_radius_km, created_by) VALUES
('inc-karachi-heat',   'PK','Sindh',     'Karachi heatwave',                 'heatwave','extreme','Drill scenario modelled on the June 2015 Karachi heatwave', 24.890, 67.060, 45,  'seed'),
('inc-sindh-flood',    'PK','Sindh',     'Indus right-bank flooding, Dadu',  'flood',   'high',   'Drill scenario modelled on the 2022 Sindh floods',          26.900, 67.900, 160, 'seed'),
('inc-rajasthan-heat', 'IN','Rajasthan', 'Western Rajasthan heatwave',       'heatwave','high',   'Drill scenario (pre-monsoon heat)',                          26.300, 72.600, 220, 'seed'),
('inc-odisha-cyclone', 'IN','Odisha',    'Cyclone landfall near Puri',       'cyclone', 'extreme','Drill scenario modelled on Cyclone Fani (2019)',             19.810, 85.850, 120, 'seed');

-- ---- Resources ---------------------------------------------------------
-- Columns: id, country, district, name, category, mobility, operator, status,
--          capacity_total, capacity_available, unit, lat, lon, last_verified_at, metadata
INSERT OR IGNORE INTO resources (id, country_code, district_id, name, category, mobility, operator, status, capacity_total, capacity_available, capacity_unit, lat, lon, last_verified_at, metadata) VALUES
-- Karachi (heatwave)
('r-khi-south-hosp',   'PK','pk-karachi-south',  'Karachi South heatstroke ward',     'hospital',      'fixed', 'Health Department',  'available',  60,   18, 'beds',       24.8607, 67.0099, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-khi-central-hosp', 'PK','pk-karachi-central','Karachi Central heatstroke ward',   'hospital',      'fixed', 'Health Department',  'limited',    40,    5, 'beds',       24.9200, 67.0300, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-khi-korangi-hosp', 'PK','pk-korangi',        'Korangi heatstroke ward',           'hospital',      'fixed', 'Health Department',  'available',  50,   22, 'beds',       24.8330, 67.1250, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-khi-malir-hosp',   'PK','pk-malir',          'Malir district hospital',           'hospital',      'fixed', 'Health Department',  'available',  35,   14, 'beds',       24.9430, 67.2050, strftime('%Y-%m-%dT%H:%M:%SZ','now','-5 hours'),   '{"synthetic":true}'),
('r-khi-lyari-cool',   'PK','pk-karachi-south',  'Lyari community cooling centre',    'cooling_center','fixed', 'KMC',                'available', 250,  180, 'people',     24.8640, 67.0050, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-khi-saddar-cool',  'PK','pk-karachi-south',  'Saddar cooling centre',             'cooling_center','fixed', 'KMC',                'available', 150,   90, 'people',     24.8570, 67.0280, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-khi-orangi-cool',  'PK','pk-karachi-west',   'Orangi cooling centre',             'cooling_center','fixed', 'KMC',                'unknown',   300, NULL, 'people',     24.9520, 66.9730, strftime('%Y-%m-%dT%H:%M:%SZ','now','-52 hours'),  '{"synthetic":true,"stale_reason":"No reply from site staff"}'),
('r-khi-korangi-cool', 'PK','pk-korangi',        'Korangi cooling centre',            'cooling_center','fixed', 'KMC',                'available', 200,  120, 'people',     24.8350, 67.1450, strftime('%Y-%m-%dT%H:%M:%SZ','now','-4 hours'),   '{"synthetic":true}'),
('r-khi-baldia-cool',  'PK','pk-keamari',        'Baldia cooling centre',             'cooling_center','fixed', 'KMC',                'limited',   120,   15, 'people',     24.9050, 66.9600, strftime('%Y-%m-%dT%H:%M:%SZ','now','-6 hours'),   '{"synthetic":true}'),
('r-khi-gulshan-water','PK','pk-karachi-east',   'Gulshan water point',               'water_point',   'fixed', 'KW&SC',              'available',20000,12000,'litres/day', 24.9200, 67.0950, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-khi-orangi-water', 'PK','pk-karachi-west',   'Orangi water point',                'water_point',   'fixed', 'KW&SC',              'unknown', 15000, NULL, 'litres/day', 24.9450, 66.9810, strftime('%Y-%m-%dT%H:%M:%SZ','now','-72 hours'),  '{"synthetic":true,"stale_reason":"Last contact 3 days ago"}'),
('r-khi-amb-ks1',      'PK','pk-karachi-south',  'Ambulance KS-1',                    'ambulance',     'mobile','Rescue service',     'available',   1,    1, 'vehicles',   24.8700, 67.0100, strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 minutes'),'{"synthetic":true}'),
('r-khi-amb-ke2',      'PK','pk-karachi-east',   'Ambulance KE-2',                    'ambulance',     'mobile','Rescue service',     'available',   1,    1, 'vehicles',   24.9000, 67.0900, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-khi-amb-kw3',      'PK','pk-karachi-west',   'Ambulance KW-3',                    'ambulance',     'mobile','Rescue service',     'available',   1,    1, 'vehicles',   24.9400, 66.9900, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-khi-amb-kr4',      'PK','pk-korangi',        'Ambulance KR-4',                    'ambulance',     'mobile','Rescue service',     'unknown',     1, NULL, 'vehicles',   24.8400, 67.1300, strftime('%Y-%m-%dT%H:%M:%SZ','now','-48 hours'),  '{"synthetic":true,"stale_reason":"GPS tracker offline"}'),
('r-khi-malir-tanker', 'PK','pk-malir',          'Malir water tanker fleet',          'water_tanker',  'mobile','KW&SC',              'available',   6,    4, 'tankers',    24.9500, 67.1900, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-khi-relief-depot', 'PK','pk-karachi-east',   'Karachi relief supply depot',       'supply_depot',  'mobile','PDMA Sindh',         'available',2000, 1400, 'kits',       24.8950, 67.0800, strftime('%Y-%m-%dT%H:%M:%SZ','now','-6 hours'),   '{"synthetic":true,"contents":"ORS, water, cooling towels"}'),
-- Upper Sindh (flood)
('r-ds-dadu-hosp',     'PK','pk-dadu',           'Dadu civil hospital',               'hospital',      'fixed', 'Health Department',  'limited',   120,   20, 'beds',       26.7300, 67.7800, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-ds-larkana-hosp',  'PK','pk-larkana',        'Larkana teaching hospital',         'hospital',      'fixed', 'Health Department',  'available', 300,   60, 'beds',       27.5600, 68.2200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-ds-dadu-camp',     'PK','pk-dadu',           'Dadu relief camp (high school)',    'shelter',       'fixed', 'District administration','available',1500,900,'people',   26.7400, 67.7600, strftime('%Y-%m-%dT%H:%M:%SZ','now','-4 hours'),   '{"synthetic":true}'),
('r-ds-mehar-camp',    'PK','pk-dadu',           'Mehar relief camp',                 'shelter',       'fixed', 'District administration','unknown', 1000, NULL,'people',   27.1800, 67.8200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-60 hours'),  '{"synthetic":true,"stale_reason":"Road access cut, no report"}'),
('r-ds-johi-camp',     'PK','pk-dadu',           'Johi relief camp',                  'shelter',       'fixed', 'District administration','available', 800, 300,'people',   26.6900, 67.6100, strftime('%Y-%m-%dT%H:%M:%SZ','now','-5 hours'),   '{"synthetic":true}'),
('r-ds-qambar-camp',   'PK','pk-qambar',         'Qambar relief camp',                'shelter',       'fixed', 'District administration','available',1200, 500,'people',   27.5870, 68.0010, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-ds-sehwan-camp',   'PK','pk-jamshoro',       'Sehwan relief camp',                'shelter',       'fixed', 'District administration','limited',  600,  80,'people',   26.4250, 67.8600, strftime('%Y-%m-%dT%H:%M:%SZ','now','-8 hours'),   '{"synthetic":true}'),
('r-ds-jacobabad-camp','PK','pk-jacobabad',      'Jacobabad relief camp',             'shelter',       'fixed', 'District administration','available', 900, 600,'people',   28.2800, 68.4400, strftime('%Y-%m-%dT%H:%M:%SZ','now','-4 hours'),   '{"synthetic":true}'),
('r-ds-dadu-boats',    'PK','pk-dadu',           'Dadu boat rescue team',             'rescue_team',   'mobile','Rescue service',     'available',   6,    4, 'boats',      26.7350, 67.7900, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-ds-larkana-boats', 'PK','pk-larkana',        'Larkana boat rescue team',          'rescue_team',   'mobile','Rescue service',     'available',   5,    5, 'boats',      27.5550, 68.2050, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-ds-larkana-depot', 'PK','pk-larkana',        'Larkana relief supply depot',       'supply_depot',  'mobile','PDMA Sindh',         'available',5000, 3200, 'kits',       27.5500, 68.2300, strftime('%Y-%m-%dT%H:%M:%SZ','now','-6 hours'),   '{"synthetic":true,"contents":"Tents, food rations, hygiene kits"}'),
('r-ds-amb-dd1',       'PK','pk-dadu',           'Ambulance DD-1',                    'ambulance',     'mobile','Rescue service',     'available',   1,    1, 'vehicles',   26.7280, 67.7750, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-ds-larkana-tanker','PK','pk-larkana',        'Larkana water tanker fleet',        'water_tanker',  'mobile','Public Health Engineering','available',8, 5, 'tankers',    27.5600, 68.2000, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
-- Western Rajasthan (heatwave)
('r-rj-jodhpur-hosp',  'IN','in-jodhpur',        'Jodhpur heatstroke ward',           'hospital',      'fixed', 'Medical & Health Dept','available', 80,  25, 'beds',       26.2850, 73.0200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-rj-barmer-hosp',   'IN','in-barmer',         'Barmer district hospital',          'hospital',      'fixed', 'Medical & Health Dept','limited',   40,   6, 'beds',       25.7500, 71.3900, strftime('%Y-%m-%dT%H:%M:%SZ','now','-4 hours'),   '{"synthetic":true}'),
('r-rj-bikaner-hosp',  'IN','in-bikaner',        'Bikaner heatstroke ward',           'hospital',      'fixed', 'Medical & Health Dept','available', 60,  20, 'beds',       28.0100, 73.3150, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-rj-jaipur-hosp',   'IN','in-jaipur',         'Jaipur heatstroke ward',            'hospital',      'fixed', 'Medical & Health Dept','available',150,  40, 'beds',       26.9050, 75.8150, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-rj-jodhpur-cool',  'IN','in-jodhpur',        'Jodhpur city cooling centre',       'cooling_center','fixed', 'Municipal Corporation','available',300, 210, 'people',     26.2900, 73.0300, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-rj-barmer-cool',   'IN','in-barmer',         'Barmer cooling centre',             'cooling_center','fixed', 'Municipal Council',  'unknown',   150, NULL, 'people',     25.7450, 71.3950, strftime('%Y-%m-%dT%H:%M:%SZ','now','-50 hours'),  '{"synthetic":true,"stale_reason":"Power status unconfirmed"}'),
('r-rj-bikaner-cool',  'IN','in-bikaner',        'Bikaner cooling centre',            'cooling_center','fixed', 'Municipal Corporation','available',200, 140, 'people',     28.0250, 73.3100, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-rj-jaipur-cool',   'IN','in-jaipur',         'Jaipur cooling centre',             'cooling_center','fixed', 'Municipal Corporation','available',400, 260, 'people',     26.9150, 75.7900, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-rj-jodhpur-water', 'IN','in-jodhpur',        'Jodhpur drinking water point',      'water_point',   'fixed', 'PHED',               'available',10000, 7000,'litres/day', 26.2700, 73.0100, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-rj-amb-jd1',       'IN','in-jodhpur',        'Ambulance JD-1',                    'ambulance',     'mobile','State ambulance service','available',1,  1, 'vehicles',   26.2400, 73.0200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-rj-amb-bm1',       'IN','in-barmer',         'Ambulance BM-1',                    'ambulance',     'mobile','State ambulance service','available',1,  1, 'vehicles',   25.7500, 71.3800, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-rj-barmer-tanker', 'IN','in-barmer',         'Barmer water tanker fleet',         'water_tanker',  'mobile','PHED',               'available',  10,    6, 'tankers',    25.7600, 71.4000, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-rj-jodhpur-depot', 'IN','in-jodhpur',        'Jodhpur relief supply depot',       'supply_depot',  'mobile','SDMA Rajasthan',     'available',3000, 2100, 'kits',       26.2500, 73.0400, strftime('%Y-%m-%dT%H:%M:%SZ','now','-5 hours'),   '{"synthetic":true,"contents":"ORS, water, shade cloth"}'),
-- Coastal Odisha (cyclone)
('r-od-puri-hosp',     'IN','in-puri',           'Puri district hospital',            'hospital',      'fixed', 'Health & FW Dept',   'available', 120,   30, 'beds',       19.8100, 85.8300, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-od-bbsr-hosp',     'IN','in-khordha',        'Bhubaneswar capital hospital',      'hospital',      'fixed', 'Health & FW Dept',   'available', 400,   70, 'beds',       20.2600, 85.8200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-od-cuttack-hosp',  'IN','in-cuttack',        'Cuttack medical college hospital',  'hospital',      'fixed', 'Health & FW Dept',   'limited',   600,   40, 'beds',       20.4700, 85.8900, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-od-puri-shelter',  'IN','in-puri',           'Puri town cyclone shelter',         'shelter',       'fixed', 'OSDMA',              'available',1500, 1200, 'people',     19.8000, 85.8200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 hours'),   '{"synthetic":true}'),
('r-od-satapada-shel', 'IN','in-puri',           'Satapada cyclone shelter',          'shelter',       'fixed', 'OSDMA',              'available',1000, 1000, 'people',     19.6700, 85.4400, strftime('%Y-%m-%dT%H:%M:%SZ','now','-4 hours'),   '{"synthetic":true}'),
('r-od-astaranga-shel','IN','in-puri',           'Astaranga cyclone shelter',         'shelter',       'fixed', 'OSDMA',              'unknown',   800, NULL, 'people',     19.9950, 86.3000, strftime('%Y-%m-%dT%H:%M:%SZ','now','-50 hours'),  '{"synthetic":true,"stale_reason":"Caretaker unreachable"}'),
('r-od-erasama-shel',  'IN','in-jagatsinghpur',  'Erasama cyclone shelter',           'shelter',       'fixed', 'OSDMA',              'available', 900,  700, 'people',     20.1800, 86.3300, strftime('%Y-%m-%dT%H:%M:%SZ','now','-5 hours'),   '{"synthetic":true}'),
('r-od-bbsr-rescue',   'IN','in-khordha',        'State rapid-response rescue team',  'rescue_team',   'mobile','State disaster force','available',   4,    4, 'teams',      20.3000, 85.8200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-od-cuttack-rescue','IN','in-cuttack',        'Cuttack rescue team',               'rescue_team',   'mobile','Fire & emergency services','available',3, 3, 'teams',      20.4600, 85.8800, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}'),
('r-od-amb-pr1',       'IN','in-puri',           'Ambulance PR-1',                    'ambulance',     'mobile','State ambulance service','available',1,  1, 'vehicles',   19.8150, 85.8300, strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hours'),   '{"synthetic":true}'),
('r-od-bbsr-depot',    'IN','in-khordha',        'Bhubaneswar relief supply depot',   'supply_depot',  'mobile','OSDMA',              'available',8000, 6000, 'kits',       20.2900, 85.8400, strftime('%Y-%m-%dT%H:%M:%SZ','now','-4 hours'),   '{"synthetic":true,"contents":"Tarpaulins, dry rations, torches"}'),
('r-od-puri-tanker',   'IN','in-puri',           'Puri water tanker fleet',           'water_tanker',  'mobile','Public Health Engineering','available',5, 3, 'tankers',    19.8200, 85.8200, strftime('%Y-%m-%dT%H:%M:%SZ','now','-2 hours'),   '{"synthetic":true}');

INSERT INTO audit_events (actor_role, actor_id, action, entity_type, entity_id, payload_json)
SELECT 'system','seed','demo_data_loaded','database','crisisgrid','{"version":"2","districts":22,"incidents":4}'
WHERE NOT EXISTS (SELECT 1 FROM audit_events WHERE action = 'demo_data_loaded');
