"""Builds src/plants.json from the WRI Global Power Plant Database (CC BY 4.0).
Usage: python scripts/build_plants.py path/to/global_power_plant_database.csv"""
import csv, json, sys, collections
ISO = {'ALB':'AL','AUT':'AT','BIH':'BA','BEL':'BE','BGR':'BG','CHE':'CH','CZE':'CZ','DEU':'DE','DNK':'DK','EST':'EE','ESP':'ES','FIN':'FI',
 'FRA':'FR','GBR':'GB','GRC':'GR','HRV':'HR','HUN':'HU','IRL':'IE','ITA':'IT','LTU':'LT','LUX':'LU','LVA':'LV','MNE':'ME','MKD':'MK',
 'NLD':'NL','NOR':'NO','POL':'PL','PRT':'PT','ROU':'RO','SRB':'RS','SWE':'SE','SVN':'SI','SVK':'SK',
 'ISL':'IS','UKR':'UA','BLR':'BY','TUR':'TR','CYP':'CY','MDA':'MD','MLT':'MT','XKX':'XK','AND':'AD','LIE':'LI','MCO':'MC','SMR':'SM','VAT':'VA'}
FUEL = {'Coal':'coal','Gas':'gas','Oil':'oil','Nuclear':'nuc','Hydro':'hydro','Wind':'wind','Solar':'solar','Biomass':'bio','Waste':'waste',
 'Geothermal':'geo','Storage':'pump','Other':'oth','Cogeneration':'gas','Petcoke':'oil','Wave and Tidal':'hydro'}
CLOSED_NUCLEAR = {'DE'}  # Germany shut its last reactors in April 2023
rows = collections.defaultdict(list)
for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    cc = ISO.get(r['country']); f = FUEL.get(r['primary_fuel'])
    if not cc or not f: continue
    if f == 'nuc' and cc in CLOSED_NUCLEAR: continue
    mw = float(r['capacity_mw'] or 0)
    rows[cc].append([round(float(r['latitude']), 3), round(float(r['longitude']), 3), f, round(mw), r['name'].strip()])
out = {}
for cc, ps in rows.items():
    ps.sort(key=lambda p: -p[3])
    big = [p for p in ps if p[2] not in ('wind', 'solar') and p[3] >= (20 if p[2] in ('hydro', 'pump') else 50)][:220]
    ren = [p for p in ps if p[2] in ('wind', 'solar') and p[3] >= 5][:350]
    out[cc] = big + ren
json.dump(out, open(sys.argv[2] if len(sys.argv) > 2 else 'src/plants.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print({k: len(v) for k, v in out.items()})
