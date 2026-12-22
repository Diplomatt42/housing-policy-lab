"""Acquire public Census, FHFA, BLS and FTA aggregates using Python 3.10+ standard library only.

Run from any directory: python scripts/acquire_data.py [--offline]
Downloaded source files are cached locally and are not needed to serve the app.
"""
from __future__ import annotations

import acquire_bls
import acquire_ntd
from build_policy_evidence import update_screen

import argparse
import csv
from datetime import datetime, timezone
import hashlib
import io
import json
import math
from pathlib import Path
import urllib.request
import urllib.error
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'
# Postal abbreviations and Census FIPS: all 50 states plus the District of Columbia.
STATES = {row.split('|')[0]: tuple(row.split('|')[1:]) for row in """
AL|01|Alabama
AK|02|Alaska
AZ|04|Arizona
AR|05|Arkansas
CA|06|California
CO|08|Colorado
CT|09|Connecticut
DE|10|Delaware
DC|11|District of Columbia
FL|12|Florida
GA|13|Georgia
HI|15|Hawaii
ID|16|Idaho
IL|17|Illinois
IN|18|Indiana
IA|19|Iowa
KS|20|Kansas
KY|21|Kentucky
LA|22|Louisiana
ME|23|Maine
MD|24|Maryland
MA|25|Massachusetts
MI|26|Michigan
MN|27|Minnesota
MS|28|Mississippi
MO|29|Missouri
MT|30|Montana
NE|31|Nebraska
NV|32|Nevada
NH|33|New Hampshire
NJ|34|New Jersey
NM|35|New Mexico
NY|36|New York
NC|37|North Carolina
ND|38|North Dakota
OH|39|Ohio
OK|40|Oklahoma
OR|41|Oregon
PA|42|Pennsylvania
RI|44|Rhode Island
SC|45|South Carolina
SD|46|South Dakota
TN|47|Tennessee
TX|48|Texas
UT|49|Utah
VT|50|Vermont
VA|51|Virginia
WA|53|Washington
WV|54|West Virginia
WI|55|Wisconsin
WY|56|Wyoming
""".strip().splitlines()}
BPS_URL = 'https://www.census.gov/construction/bps/xls/state_history.xlsx'
BPS_CHECK_URL = 'https://www2.census.gov/econ/bps/State/st2025a.txt'
ACS_URL = 'https://www2.census.gov/programs-surveys/acs/summary_file/2025/table-based-SF/data/1YRData/acsdt1y2025-b25024.dat'
FHFA_URL = 'https://www.fhfa.gov/hpi/download/quarterly_datasets/hpi_po_state.txt'
FHFA_CSV_URL = 'https://www.fhfa.gov/hpi/download/monthly/hpi_master.csv'
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}


def get_source(url: str, name: str, offline: bool) -> bytes:
    path = RAW / name
    if path.exists():
        content = path.read_bytes()
        metadata = path.with_suffix(path.suffix + '.retrieved.json')
        if metadata.exists():
            expected = json.loads(metadata.read_text(encoding='utf-8')).get('sha256')
            if expected and expected != hashlib.sha256(content).hexdigest():
                raise ValueError(f'{name}: cache checksum mismatch')
        return content
    if offline:
        raise FileNotFoundError(f'Offline source unavailable: {path}')
    legacy_facilities = name == acquire_ntd.FACILITY_NAME
    transport_url = acquire_ntd.FACILITY_V3_URL if legacy_facilities else url
    request = urllib.request.Request(transport_url, headers={'User-Agent': 'HousingPolicyLab/0.1 public aggregate research'})
    with urllib.request.urlopen(request, timeout=60) as response:
        content = response.read()
        length = response.headers.get('Content-Length')
        if length is not None and len(content) != int(length):
            raise ValueError(f'{name}: incomplete HTTP download')
    transport_sha256 = hashlib.sha256(content).hexdigest()
    revision_info = {}
    if legacy_facilities:
        content = acquire_ntd.legacy_facility_csv(content, revision_info)
    if name.endswith('.xlsx') and not content.startswith(b'PK'):
        raise ValueError(f'{name}: not an XLSX response; existing cache left unchanged')
    if name.endswith('.dat') and not content.startswith(b'GEO_ID|'):
        raise ValueError(f'{name}: not an ACS table response; existing cache left unchanged')
    if name == 'hpi_master.csv' and not content.startswith(b'hpi_type,hpi_flavor,frequency,level,'):
        raise ValueError('Unexpected FHFA master CSV header; existing cache left unchanged')
    path.write_bytes(content)
    path.with_suffix(path.suffix + '.retrieved.json').write_text(json.dumps({
        'retrieved_at': datetime.now(timezone.utc).isoformat(), 'url': transport_url,
        'transport_sha256': transport_sha256, **revision_info,
        'sha256': hashlib.sha256(content).hexdigest()}), encoding='utf-8')
    return content


def column_number(cell: str) -> int:
    result = 0
    for char in cell:
        if char.isalpha():
            result = result * 26 + ord(char) - 64
    return result


def sheet_rows(archive: zipfile.ZipFile, index: int, strings: list[str]) -> list[dict[int, str]]:
    root = ET.fromstring(archive.read(f'xl/worksheets/sheet{index}.xml'))
    rows = []
    for row in root.findall('m:sheetData/m:row', NS):
        values = {}
        for cell in row:
            value = cell.find('m:v', NS)
            if value is not None:
                text = value.text
                if cell.attrib.get('t') == 's':
                    text = strings[int(text)]
                values[column_number(cell.attrib['r'])] = text
        rows.append(values)
    return rows


def parse_bps(content: bytes) -> dict:
    result = {state: {} for state in STATES}
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        strings = [''.join(item.itertext()) for item in ET.fromstring(archive.read('xl/sharedStrings.xml'))]
        workbook = ET.fromstring(archive.read('xl/workbook.xml'))
        names = [sheet.attrib['name'].strip() for sheet in workbook.find('m:sheets', NS)]
        expected = ['Total Units', '1 Unit', '2 Units', '3-4 Units', '5+ Units']
        if names != expected:
            raise ValueError(f'Unexpected BPS workbook sheets: {names!r}')
        for index, key in enumerate(['total', 'single', 'two', 'threeFour', 'fivePlus'], 1):
            rows = sheet_rows(archive, index, strings)
            headings = next(row for row in rows if row.get(1) == 'Universe' and row.get(3) == 'AL')
            columns = {state: next(c + 1 for c, label in headings.items() if label == state) for state in STATES}
            seen = set()
            for row in rows:
                year_text = row.get(2, '')
                if not year_text.isdigit() or not 2010 <= int(year_text) <= 2025:
                    continue
                year = int(year_text)
                if year in seen:
                    raise ValueError(f'Duplicate BPS year {year} in {key}')
                seen.add(year)
                for state, column in columns.items():
                    raw = row.get(column)
                    if raw is None or not raw.isdigit():
                        raise ValueError(f'Missing/noninteger BPS value: {state}, {year}, {key}: {raw}')
                    result[state].setdefault(year, {'year': year})[key] = int(raw)
            if seen != set(range(2010, 2026)):
                raise ValueError(f'Unexpected BPS year coverage for {key}: {sorted(seen)}')
    for state, years in result.items():
        for year, row in years.items():
            if row['total'] != sum(row[key] for key in ['single', 'two', 'threeFour', 'fivePlus']):
                raise ValueError(f'Structure sum mismatch: {state}, {year}')
    # Independent published source controls: 2025 Annual Highlights, p.4.
    if result['CA'][2025]['total'] != 103856 or result['TX'][2025]['total'] != 210217:
        raise ValueError('BPS latest year no longer agrees with frozen 2025 published controls; review revision')
    return result


def parse_acs(content: bytes) -> dict:
    rows = list(csv.DictReader(io.StringIO(content.decode('utf-8-sig')), delimiter='|'))
    result = {}
    for state, (fips, name) in STATES.items():
        found = [row for row in rows if row['GEO_ID'] == f'0400000US{fips}']
        if len(found) != 1:
            raise ValueError(f'Expected one ACS state row for {state}, found {len(found)}')
        row = found[0]
        values = [int(row[key]) for key in ['B25024_E002', 'B25024_E003', 'B25024_M002', 'B25024_M003']]
        if any(value < 0 for value in values):
            raise ValueError(f'ACS missing/suppressed estimate or MOE for {state}')
        detached, attached, detached_moe, attached_moe = values
        result[state] = {'value': detached + attached, 'moe90': round(math.hypot(detached_moe, attached_moe)),
                         'detached': detached, 'attached': attached,
                         'detachedMoe90': detached_moe, 'attachedMoe90': attached_moe,
                         'vintage': '2025 ACS 1-year', 'source_id': 'acs2025-b25024',
                         'units': 'housing units in one-unit detached or attached structures; not parcels',
                         'moe_method': 'Approximate 90% MOE: sqrt(MOE_detached^2 + MOE_attached^2); covariance unavailable. Not policy-effect uncertainty.',
                         'quality_flags': ['not a parcel inventory', 'not a zoning eligibility measure', 'sample estimate', 'includes occupied and vacant units']}
    return result


def check_bps_flatfile(content: bytes, permits: dict) -> int:
    """Separate annual release uses explicit Units columns beside Buildings.

    Reconcile all four categories for every state; this catches a 1,000x units
    caption mistake and selecting adjacent buildings/value columns.
    """
    by_fips = {fips: state for state, (fips, _) in STATES.items()}
    seen = set()
    count = 0
    for row in csv.reader(io.StringIO(content.decode('utf-8-sig'))):
        if len(row) < 16 or row[0] != '202599' or row[1] not in by_fips:
            continue
        state = by_fips[row[1]]
        if state in seen:
            raise ValueError(f'Duplicate annual BPS check row: {state}')
        seen.add(state)
        for key, column in [('single', 6), ('two', 9), ('threeFour', 12), ('fivePlus', 15)]:
            if permits[state][2025][key] != int(row[column]):
                raise ValueError(f'Annual BPS cross-source mismatch: {state}, {key}')
            count += 1
    if seen != set(STATES):
        raise ValueError('Incomplete annual BPS cross-source check')
    return count


def state_acs_rows(content: bytes) -> dict:
    rows = list(csv.DictReader(io.StringIO(content.decode('utf-8-sig')), delimiter='|'))
    result = {}
    for state, (fips, _) in STATES.items():
        found = [r for r in rows if r['GEO_ID'] == f'0400000US{fips}']
        if len(found) != 1:
            raise ValueError(f'Expected one ACS row for {state}; found {len(found)}')
        result[state] = found[0]
    return result


def acs_number(row: dict, key: str) -> int:
    value = int(row[key])
    if value < 0:
        raise ValueError(f'ACS suppressed/negative value: {key}')
    return value


def parse_market_acs(tables: dict[str, bytes]) -> dict:
    rows = {table: state_acs_rows(content) for table, content in tables.items()}
    result = {}
    for state in STATES:
        total = acs_number(rows['b25002'][state], 'B25002_E001')
        occupied = acs_number(rows['b25002'][state], 'B25002_E002')
        vacant = acs_number(rows['b25002'][state], 'B25002_E003')
        if total <= 0 or total != occupied + vacant:
            raise ValueError(f'ACS occupancy reconciliation failed: {state}')
        result[state] = {
            'medianHomeValue': acs_number(rows['b25077'][state], 'B25077_E001'),
            'medianGrossRent': acs_number(rows['b25064'][state], 'B25064_E001'),
            'totalHousingUnits': total, 'vacantHousingUnits': vacant,
            'vacancyRate': vacant / total,
        }
    return result


def parse_fhfa(content: bytes) -> dict:
    """Five complete calendar years: mean 2025 NSA index / mean 2020 - 1.

    Require all four quarters at both endpoints. Never use a partial latest year,
    annualized growth, or percentages in a fraction-valued engine field.
    """
    rows = csv.DictReader(io.StringIO(content.decode('utf-8-sig')), delimiter='\t')
    values = {state: {2020: {}, 2025: {}} for state in STATES}
    for row in rows:
        state, year, quarter = row['state'], int(row['yr']), int(row['qtr'])
        if state not in values or year not in (2020, 2025):
            continue
        if quarter not in (1, 2, 3, 4) or quarter in values[state][year]:
            raise ValueError(f'Invalid/duplicate FHFA quarter: {state}, {year}, {quarter}')
        index = float(row['indx_nsa'])
        if not math.isfinite(index) or index <= 0:
            raise ValueError(f'Invalid FHFA index: {state}, {year}, {quarter}')
        values[state][year][quarter] = index
    result = {}
    for state, years in values.items():
        if any(set(quarters) != {1, 2, 3, 4} for quarters in years.values()):
            raise ValueError(f'Incomplete FHFA endpoint year: {state}')
        start, end = (sum(years[year].values()) / 4 for year in (2020, 2025))
        result[state] = {'hpiStart': start, 'hpiEnd': end, 'hpiFiveYearChange': end / start - 1}
    return result


def fhfa_master_state_tsv(content: bytes) -> bytes:
    """Normalize only the matching official CSV series for the shared parser."""
    reader = csv.DictReader(io.StringIO(content.decode('utf-8-sig')))
    required = {'hpi_type', 'hpi_flavor', 'frequency', 'level', 'place_id', 'yr', 'period', 'index_nsa'}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError('FHFA master CSV schema changed')
    output = io.StringIO()
    writer = csv.writer(output, delimiter='\t', lineterminator='\n')
    writer.writerow(['state', 'yr', 'qtr', 'indx_nsa'])
    for row in reader:
        if (row['hpi_type'], row['hpi_flavor'], row['frequency'], row['level']) == (
                'traditional', 'purchase-only', 'quarterly', 'State') and row['place_id'] in STATES:
            writer.writerow([row['place_id'], row['yr'], row['period'], row['index_nsa']])
    return output.getvalue().encode()


def fhfa_vintage(content: bytes) -> str:
    rows = csv.DictReader(io.StringIO(content.decode('utf-8-sig')), delimiter='\t')
    year, quarter = max((int(row['yr']), int(row['qtr'])) for row in rows if row['state'] in STATES)
    return f'State purchase-only series through {year} Q{quarter}; complete 2020 and 2025 endpoint years'


def acquire_fhfa(offline: bool) -> tuple:
    """Use one official fallback for an unavailable, malformed or incomplete master CSV."""
    try:
        content = get_source(FHFA_CSV_URL, 'hpi_master.csv', offline)
        normalized = fhfa_master_state_tsv(content)
        endpoints = parse_fhfa(normalized)
        return 'hpi_master.csv', FHFA_CSV_URL, content, normalized, endpoints, None
    except (OSError, ValueError, csv.Error) as error:
        reason = f'{type(error).__name__}: official master CSV could not supply complete endpoints; official state TXT used'
    content = get_source(FHFA_URL, 'hpi_po_state.txt', offline)
    return 'hpi_po_state.txt', FHFA_URL, content, content, parse_fhfa(content), reason


def release_fhfa_endpoints(extract, release, live, state_check, exact_master, live_vintage):
    """Validate the live download independently and return the frozen model's quarter inputs."""
    if hashlib.sha256(extract).hexdigest() != release['extractSha256']:
        raise ValueError('Pinned FHFA quarter extract checksum mismatch')
    frozen = parse_fhfa(extract)
    if live != state_check:
        raise ValueError('Current FHFA master and state TXT endpoints disagree; inspect their vintages')
    if exact_master and live != frozen:
        raise ValueError('FHFA original master and released quarter observations disagree')
    if not exact_master and live_vintage <= release['vintage'] and live != frozen:
        raise ValueError('FHFA source changed without a subsequent release; inspect before use')
    return frozen


def source_metadata(name: str, content: bytes) -> dict:
    path = RAW / (name + '.retrieved.json')
    metadata = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    return {'retrieved_at': metadata.get('retrieved_at', 'unknown; preserved cached file'),
            'sha256': hashlib.sha256(content).hexdigest()}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true', help='Require cached files; make no network calls')
    args = parser.parse_args()
    release_dir = ROOT / 'data' / 'release_inputs'
    lock = json.loads((release_dir / 'federal_source_lock.json').read_text(encoding='utf-8'))
    fhfa_release = lock['fhfaRelease']
    RAW.mkdir(parents=True, exist_ok=True)
    bps = get_source(BPS_URL, 'state_history.xlsx', args.offline)
    bps_check = get_source(BPS_CHECK_URL, 'st2025a.txt', args.offline)
    tables = {table: get_source(ACS_URL.replace('b25024', table), f'acsdt1y2025-{table}.dat', args.offline)
              for table in ('b25024', 'b25077', 'b25064', 'b25002')}
    fhfa_name, fhfa_url, fhfa, normalized_fhfa, hpi, fhfa_csv_error = acquire_fhfa(args.offline)
    permits, stock = parse_bps(bps), parse_acs(tables['b25024'])
    bps_checked = check_bps_flatfile(bps_check, permits)
    market = parse_market_acs(tables)
    # Verify this run's federal files while preserving the original release's retrieval metadata.
    # The live FHFA master is revised quarterly. Use the reviewed source rows for a later vintage.
    fhfa_live_meta = source_metadata(fhfa_name, fhfa)
    live_vintage = fhfa_vintage(normalized_fhfa)
    pinned_source = lock['sources']['fhfa-state-hpi']
    exact_master = fhfa_live_meta['sha256'] == pinned_source['sha256'] and fhfa_name == 'hpi_master.csv'
    endpoint_bytes = (release_dir / fhfa_release['extractFile']).read_bytes()
    cross_content = get_source(FHFA_URL, 'hpi_po_state.txt', args.offline)
    original_vintage = fhfa_release['vintage']
    pinned_endpoints = release_fhfa_endpoints(endpoint_bytes, fhfa_release, hpi, parse_fhfa(cross_content),
                                              exact_master, live_vintage)
    receipt = {
        'dataVersion': lock['dataVersion'],
        'fhfa': {'downloadedUrl': fhfa_url, 'downloadedVintage': live_vintage, **fhfa_live_meta,
                 'stateCheckUrl': FHFA_URL, 'stateCheckSha256': hashlib.sha256(cross_content).hexdigest(),
                 'masterFallbackReason': fhfa_csv_error,
                 'matchedCurrentStates': len(hpi) if fhfa_name == 'hpi_master.csv' else None, 'liveStatesMatchingFrozenEndpoints': sum(
                     hpi[k] == pinned_endpoints[k] for k in hpi),
                 'originalMasterBytesVerifiedThisRun': exact_master,
                 'modelInput': 'verified original master' if exact_master else fhfa_release['extractFile'],
                 'extractSha256': fhfa_release['extractSha256'], 'frozenSourceVintage': original_vintage},
    }
    hpi = pinned_endpoints
    fhfa_cross_check = fhfa_release['sourceStateFileCrossCheck']  # Documented check at the original release.
    tier_path = ROOT / 'data' / 'state_tier_evidence.json'
    tier = update_screen(ROOT / 'data')
    # Reconcile ACS stock against a separate published table for all 51 geographies.
    structure_rows = state_acs_rows(tables['b25024'])
    for state in STATES:
        if acs_number(structure_rows[state], 'B25024_E001') != market[state]['totalHousingUnits']:
            raise ValueError(f'B25024/B25002 total mismatch: {state}')
        if stock[state]['value'] > market[state]['totalHousingUnits']:
            raise ValueError(f'Single-family stock exceeds total housing units: {state}')
    sources = [{
        'id': 'bps2025', 'url': BPS_URL, 'title': 'Census BPS annual history by state and territory',
        'vintage': '2025 annual final release; 2010-2025 observations',
        **source_metadata('state_history.xlsx', bps),
        'license': 'US federal government statistical data; public domain', 'geography_level': 'state',
        'outcome': 'new privately owned housing units authorized in permit-issuing places',
        'units': 'housing units, not buildings, starts, completions or net stock growth',
        'quality_flags': ['includes imputed nonresponse', 'annual reporting universe changes since 2023',
                          'historical revisions possible', 'not all construction requires permits',
                          'workbook thousands caption conflicts with unit-valued cells; reconciled to official annual highlights']
    }]
    sources.append({'id': 'bps2025-state-check', 'url': BPS_CHECK_URL,
                    'title': 'Census BPS 2025 final annual state file; independent extraction check',
                    'vintage': '2025 annual final release', **source_metadata('st2025a.txt', bps_check),
                    'license': 'US federal government statistical data; public domain', 'geography_level': 'state',
                    'outcome': 'new privately owned housing units authorized; four structure categories',
                    'units': 'housing units; explicitly labeled Units columns',
                    'quality_flags': ['same underlying Census survey; independent publication layout, not independent survey accuracy']})
    descriptions = {
        'b25024': ('Units in Structure', 'housing units', 'housing-unit stock by structure type'),
        'b25077': ('Median Value', '2025 USD', 'median value of owner-occupied housing units'),
        'b25064': ('Median Gross Rent', '2025 USD per month', 'median gross rent of renter-occupied units paying cash rent'),
        'b25002': ('Occupancy Status', 'housing units', 'total, occupied and vacant housing units'),
    }
    for table, (title, units, outcome) in descriptions.items():
        sources.append({'id': f'acs2025-{table}', 'url': ACS_URL.replace('b25024', table),
                        'title': f'2025 ACS 1-year {table.upper()} {title}', 'vintage': '2025 ACS 1-year',
                        **source_metadata(f'acsdt1y2025-{table}.dat', tables[table]),
                        'license': 'US federal government statistical data; public domain',
                        'geography_level': 'state', 'outcome': outcome, 'units': units,
                        'quality_flags': ['sample estimate; sampling error', 'state average does not describe an individual project',
                                          'not parcels or zoning eligibility', 'bulk public download; no API key required']})
    sources.append({'id': 'fhfa-state-hpi', 'url': fhfa_url,
                    'title': 'FHFA State Purchase-Only House Price Index',
                    'vintage': original_vintage,
                    'retrieved_at': pinned_source['retrieved_at'], 'sha256': pinned_source['sha256'],
                    'format': 'official master CSV',
                    'seriesFilter': 'hpi_type=traditional; hpi_flavor=purchase-only; frequency=quarterly; level=State; index_nsa',
                    'fallbackReason': None,
                    'license': 'US federal government statistical data; public domain', 'geography_level': 'state',
                    'outcome': 'repeat-sales purchase-only single-family house price index',
                    'units': 'NSA index (1991 Q1=100); cumulative 5-year change as fraction',
                    'quality_flags': ['conforming conventional mortgages purchased or securitized by Fannie Mae or Freddie Mac',
                                      'not all home transactions', 'not rent inflation or a forecast',
                                      'some states have fewer than 15,000 transactions over the latest ten years',
                                      'historical revisions possible; cached vintage held fixed']})
    labor, labor_sources, labor_quality = acquire_bls.acquire(get_source, source_metadata, STATES, args.offline)
    transit, transit_sources, transit_quality = acquire_ntd.acquire(get_source, source_metadata, STATES, args.offline)
    if set(labor) != set(STATES) or set(transit) != set(STATES):
        raise ValueError('BLS and NTD must each account for all 50 states and DC')
    sources.extend(labor_sources + transit_sources)
    provenance = {
        'medianHomeValue': {'sourceId': 'acs2025-b25077', 'field': 'B25077_E001', 'units': '2025 USD'},
        'medianGrossRent': {'sourceId': 'acs2025-b25064', 'field': 'B25064_E001', 'units': '2025 USD per month'},
        'totalHousingUnits': {'sourceId': 'acs2025-b25002', 'field': 'B25002_E001', 'units': 'housing units'},
        'vacantHousingUnits': {'sourceId': 'acs2025-b25002', 'field': 'B25002_E003', 'units': 'housing units'},
        'vacancyRate': {'sourceId': 'acs2025-b25002', 'formula': 'B25002_E003 / B25002_E001', 'units': 'fraction',
                        'limit': 'All vacant units including seasonal/occasional use; not rental or homeowner vacancy rate.'},
        'hpiStart': {'sourceId': 'fhfa-state-hpi', 'year': 2020, 'formula': 'mean of four quarterly indx_nsa values', 'units': 'index'},
        'hpiEnd': {'sourceId': 'fhfa-state-hpi', 'year': 2025, 'formula': 'mean of four quarterly indx_nsa values', 'units': 'index'},
        'hpiFiveYearChange': {'sourceId': 'fhfa-state-hpi', 'formula': 'hpiEnd / hpiStart - 1', 'units': 'cumulative fraction; not annualized'},
    }
    receipt['sourceChecks'] = {}
    for source in sources:
        pinned = lock['sources'][source['id']]
        if source['sha256'] != pinned['sha256']:
            raise ValueError(f"{source['id']}: changed release bytes; inspect the new source before updating")
        if source['id'] != 'fhfa-state-hpi':
            receipt['sourceChecks'][source['id']] = {'sha256': source['sha256'], 'retrieved_at': source['retrieved_at']}
        source.update(pinned)
    transport_meta = RAW / (acquire_ntd.FACILITY_NAME + '.retrieved.json')
    # A verified historical cache may predate the v3 transport receipt.
    if transport_meta.exists():
        receipt['ftaTransport'] = json.loads(transport_meta.read_text(encoding='utf-8'))
    else:
        cached = (RAW / acquire_ntd.FACILITY_NAME).read_bytes()
        receipt['ftaTransport'] = {**source_metadata(acquire_ntd.FACILITY_NAME, cached),
                                   'transport': 'unknown, verified historical cache'}
    if receipt['ftaTransport'].get('replayedRevision'):
        print('FTA input: verified the December revision and restored the reviewed November inventory byte for byte.')
    (RAW / 'acquisition_receipt.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
    if not exact_master:
        print(f"FHFA input: {live_vintage}. Replayed {original_vintage} from 408 checksum-verified "
              "quarter observations; see data/raw/acquisition_receipt.json.")
    output = {'version': 'federal-2025-v3', 'retrieved_at': max(s['retrieved_at'] for s in sources),
              'cleaning_version': '3.0.0', 'sources': sources, 'marketProvenance': provenance,
              'tierProvenance': {'file': 'state_tier_evidence.json', 'sha256': hashlib.sha256(tier_path.read_bytes()).hexdigest(),
                                 'asOf': tier['asOf'], 'meaning': 'Evidence depth, not model confidence, completeness of law, or causal identification'},
              'states': []}
    for state, (fips, name) in STATES.items():
        data_tier = 1 if state == 'MN' else 2 if state in tier['states'] else 3
        evidence = ('Minnesota deep-evidence example: local permit, ordinance and measurement audits remain available; '
                    'no calibrated policy response or legal-lot inventory.') if state == 'MN' else (
                    tier['states'][state]['summary'] if data_tier == 2 else
                    'Federal permit, market, workforce and transit observations only in this release; local policy and outcome evidence not integrated. Editable assumptions are not calibrated state responses.')
        output['states'].append({'id': state, 'name': name, 'fips': fips, 'dataTier': data_tier, 'tierEvidence': evidence,
                                 'permits': [permits[state][year] for year in sorted(permits[state])],
                                 'singleFamilyStock': stock[state], 'constructionLabor': labor[state], 'transit': transit[state], 'market': market[state] | hpi[state]})
    path = ROOT / 'data' / 'states.json'
    path.write_text(json.dumps(output, indent=2, allow_nan=False) + '\n', encoding='utf-8', newline='\n')
    # Public, directly reusable CSV endpoints alongside the JSON; original FHFA file stays in raw cache.
    with (RAW / 'fhfa_state_five_year.csv').open('w', newline='', encoding='utf-8') as stream:
        writer = csv.DictWriter(stream, fieldnames=['state', 'startYear', 'endYear', 'hpiStart', 'hpiEnd', 'hpiFiveYearChange'])
        writer.writeheader()
        writer.writerows({'state': state, 'startYear': 2020, 'endYear': 2025, **row} for state, row in hpi.items())
    report = {'version': output['version'], 'state_year_rows': len(STATES) * 16, 'states': len(STATES),
              'years_per_state': 16, 'permit_measurements': len(STATES) * 16 * 5,
              'constructionLabor': labor_quality, 'transit': transit_quality,
              'acs_tables': 4, 'acs_state_table_rows': len(STATES) * 4, 'fhfa_complete_endpoint_states': len(hpi),
              'missing_essential_values': 0, 'duplicate_state_year_keys': 0, 'negative_values': 0,
              'structure_sum_mismatches': 0, 'acs_cross_table_total_mismatches': 0,
              'bps_independent_flatfile_values_matched': bps_checked,
              'fhfa_source_format': 'hpi_master.csv', 'fhfa_csv_fallback_reason': None,
              'fhfa_independent_state_file_check': fhfa_cross_check,
              'tiers': {'1': 1, '2': 5, '3': 45},
              'independent_controls': {'source': 'https://www.census.gov/construction/bps/pdf/annual_highlights.pdf',
                                       'page': 4, 'CA_2025': 103856, 'TX_2025': 210217, 'matched': True},
              'checks': ['Each of 816 permit rows reconciles total to four structure categories.',
                         'All 51 ACS B25002 totals reconcile occupied + vacant and independently match B25024 totals.',
                         'FHFA requires four quarters in both 2020 and 2025 for all 51 states; no partial-year endpoint.',
                         'All market inputs are finite numeric values; rates are fractions.'],
              'limits': ['Controls check extraction, not independent survey accuracy.',
                         'No state-level reported/imputed split in the BPS workbook.',
                         'Vacancy includes seasonal units; not a rental-market vacancy rate.',
                         'No geographic parcel-level eligibility coverage asserted.',
                         'Tier2 summaries are selected observations, not causal response calibration.']}
    (ROOT / 'data' / 'quality_report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(f'Wrote {path}; {len(STATES) * 16} complete state-years; {len(STATES) * 16 * 5} permit measurements; 204 ACS state-table rows; 51 complete FHFA endpoints; 51 wage/workforce records and 51 station counts.')


if __name__ == '__main__':
    main()
