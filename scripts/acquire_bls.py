"""Read the BLS May 2025 statewide Occupational Employment and Wage Statistics."""
import hashlib
import io
import math
import xml.etree.ElementTree as ET
import zipfile

URL = 'https://www.bls.gov/oes/special-requests/oesm25st.zip'
CACHE_NAME = 'bls_oesm25st.zip'
SHA256 = '74d5be0e1df865517d22dc3bd1fc3a8af5f6f9e3052a2163143021505d8e04c6'
WORKBOOK = 'oesm25st/state_M2025_dl.xlsx'
SOURCE_ID = 'bls-oews-2025-state'
VINTAGE = 'May 2025 OEWS'
TOTAL = '00-0000'
CONSTRUCTION = '47-0000'
NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
FIELDS = {'AREA', 'PRIM_STATE', 'AREA_TYPE', 'NAICS', 'OWN_CODE', 'OCC_CODE',
          'O_GROUP', 'TOT_EMP', 'H_MEDIAN', 'JOBS_1000'}


def selected_rows(content):
    """Read one worksheet row at a time, retaining only the two selected SOC codes."""
    with zipfile.ZipFile(io.BytesIO(content)) as package:
        workbook = package.read(WORKBOOK)
    with zipfile.ZipFile(io.BytesIO(workbook)) as archive:
        strings = [''.join(item.itertext()) for item in ET.fromstring(archive.read('xl/sharedStrings.xml'))]
        columns = {}
        with archive.open('xl/worksheets/sheet1.xml') as worksheet:
            for _, row in ET.iterparse(worksheet, events=['end']):
                if row.tag != NS + 'row':
                    continue
                values = {}
                for cell in row:
                    column = cell.attrib['r'].rstrip('0123456789')
                    value = cell.findtext(NS + 'v', '')
                    values[column] = strings[int(value)] if cell.get('t') == 's' else value
                row.clear()
                if not columns:
                    columns = {field: column for column, field in values.items() if field in FIELDS}
                    if set(columns) != FIELDS or len(columns) != sum(v in FIELDS for v in values.values()):
                        raise ValueError('OEWS worksheet has missing or duplicate required columns')
                elif values.get(columns['OCC_CODE']) in (TOTAL, CONSTRUCTION):
                    yield {field: values.get(column, '') for field, column in columns.items()}


def positive_number(raw, label):
    try:
        value = float(raw)
    except (ValueError, TypeError) as exc:
        raise ValueError(f'OEWS {label} is missing, suppressed or nonnumeric: {raw!r}') from exc
    if not math.isfinite(value) or value <= 0:
        raise ValueError(f'OEWS {label} must be finite and positive: {raw!r}')
    return value


def workforce_measures(rows, states):
    by_state = {postal: {} for postal in states}
    for row in rows:
        postal = row['PRIM_STATE']
        if postal not in states:
            continue  # The release also covers territories.
        code = row['OCC_CODE']
        if (row['AREA'] != states[postal][0] or row['AREA_TYPE'] != '2' or
                row['NAICS'] != '000000' or row['OWN_CODE'] != '1235' or
                row['O_GROUP'] != ('total' if code == TOTAL else 'major')):
            raise ValueError(f'OEWS {postal} {code} has unexpected geography, industry, ownership or group')
        if code in by_state[postal]:
            raise ValueError(f'OEWS duplicate {postal} {code}')
        by_state[postal][code] = row

    output = {}
    for postal, observations in by_state.items():
        if set(observations) != {TOTAL, CONSTRUCTION}:
            raise ValueError(f'OEWS missing required occupation in {postal}')
        major, total = observations[CONSTRUCTION], observations[TOTAL]
        employment = positive_number(major['TOT_EMP'], f'{postal} construction employment')
        all_jobs = positive_number(total['TOT_EMP'], f'{postal} total employment')
        if employment % 10 or all_jobs % 10 or employment > all_jobs:
            raise ValueError(f'OEWS inconsistent employment counts in {postal}')
        wage = positive_number(major['H_MEDIAN'], f'{postal} median hourly wage')
        per_thousand = positive_number(major['JOBS_1000'], f'{postal} jobs per 1,000')
        # BLS rounds counts to tens and the separately published rate to three decimals.
        # Compare the possible unrounded ratios given both display precisions.
        lower = 1000 * (employment - 5) / (all_jobs + 5) - 0.0005
        upper = 1000 * (employment + 5) / (all_jobs - 5) + 0.0005
        if not lower <= per_thousand <= upper:
            raise ValueError(f'OEWS workforce share disagrees with published JOBS_1000 for {postal}')
        output[postal] = {'medianHourlyWage': round(wage, 2), 'employment': int(employment),
                          'totalEmployment': int(all_jobs), 'workforceShare': employment / all_jobs}
    mn_wage = output['MN']['medianHourlyWage']
    for row in output.values():
        row['wageIndex'] = row['medianHourlyWage'] / mn_wage
    return output


def acquire(get_source, source_metadata, states, offline):
    content = get_source(URL, CACHE_NAME, offline)
    if hashlib.sha256(content).hexdigest() != SHA256:
        raise ValueError('OEWS release checksum changed; review BLS revision before replacing vintage')
    rows = workforce_measures(selected_rows(content), states)
    source = {'id': SOURCE_ID, 'title': 'BLS Occupational Employment and Wage Statistics, state estimates',
              'url': URL, 'vintage': VINTAGE, **source_metadata(CACHE_NAME, content),
              'license': 'US federal government statistical data; public domain',
              'geography_level': 'state', 'format': 'Zipped XLSX', 'worksheet': 'state_M2025_dl',
              'seriesFilter': 'AREA_TYPE=2, NAICS=000000 (all industries), OWN_CODE=1235 (all covered ownerships)',
              'fields': {'medianHourlyWage': 'H_MEDIAN for SOC 47-0000',
                         'employment': 'TOT_EMP for SOC 47-0000', 'totalEmployment': 'TOT_EMP for SOC 00-0000',
                         'workforceShare': 'employment / totalEmployment', 'wageIndex': 'medianHourlyWage / MN medianHourlyWage'},
              'outcome': 'Cross-industry median hourly pay and employment for construction and extraction occupations',
              'units': 'USD/hour; wage and salary jobs; fraction of all covered jobs; wage ratio to Minnesota',
              'quality_flags': ['Includes extraction and nonresidential work across industries',
                                'Excludes self-employed workers',
                                'Employment estimates measure jobs held, not spare capacity or labor supply elasticity',
                                'Median hourly wages exclude employer benefit costs; they are not project bids']}
    quality = {'sourceId': SOURCE_ID, 'vintage': VINTAGE, 'states': len(rows),
               'occupationRows': len(rows) * 2, 'jobsPerThousandChecks': len(rows),
               'shareCheck': '1,000 times the ratio of published counts agrees with JOBS_1000 within BLS rounding.',
               'missingStates': [], 'suppressedRequiredValues': 0}
    return rows, [source], quality
