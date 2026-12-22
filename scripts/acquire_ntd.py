"""Build the 2025 FTA station-site proxy using only the Python standard library."""
from collections import Counter, defaultdict
import csv
from datetime import date
import hashlib
import io
import json
from pathlib import Path
import math
import re
import xml.etree.ElementTree as ET
import zipfile


FACILITY_NAME = 'ntd-2025-facility-inventory.csv'
FACILITY_URL = 'https://data.transportation.gov/api/views/mbm2-ck6q/rows.csv?accessType=DOWNLOAD'
FACILITY_V3_URL = 'https://data.transportation.gov/api/v3/views/mbm2-ck6q/query.csv?accessType=DOWNLOAD'


REVISION_FILE = Path(__file__).resolve().parents[1] / 'data/release_inputs/ntd_2025_revision.json'
REVISION_SHA256 = 'a25550dcedffaded4fe60cb130b9ca80ed66a3668a0fc48f1f7b43f6d6764015'


def reviewed_facilities(fields, rows, receipt=None):
    """Accept only a reviewed row set. A pinned reverse delta recovers November's exact bytes."""
    def encode(records):
        output = io.StringIO(newline='')
        writer = csv.writer(output, lineterminator='\n')
        writer.writerow(fields)
        writer.writerows(records)
        return output.getvalue().encode()

    data = REVISION_FILE.read_bytes()
    if hashlib.sha256(data).hexdigest() != REVISION_SHA256:
        raise ValueError('FTA revision file checksum mismatch')
    revision = json.loads(data)
    if len(rows) != 14961 or revision['reviewedSha256'] != FACILITY_SHA256:
        raise ValueError('FTA v3 rows differ from the reviewed 2025 inventory')
    id_field = fields.index('Facility ID')
    records = {row[id_field]: row for row in rows}
    order = revision['originalOrder']
    if len(records) != len(rows) or set(records) != set(order):
        raise ValueError('FTA v3 facility IDs differ from the reviewed 2025 inventory')
    digest = hashlib.sha256(encode(records[k] for k in sorted(records))).hexdigest()
    # Match the entire incoming release before restoring any single field.
    if digest == revision['revisedSortedSha256']:
        reporter = fields.index('Reporter Type')
        labels = revision['reporterTypeRestore']
        for row in records.values():
            row[reporter] = labels.get(row[reporter], row[reporter])
        for key, previous in revision['priorFieldsById'].items():
            for name, value in previous.items():
                records[key][fields.index(name)] = value
        vintage = revision['revision']
    elif digest == revision['reviewedSortedSha256']:
        vintage = 'original'
    else:
        raise ValueError('FTA v3 rows differ from the reviewed 2025 inventory. Review this new revision.')
    canonical = encode(records[key] for key in order)
    if hashlib.sha256(canonical).hexdigest() != FACILITY_SHA256:
        raise ValueError('FTA replay could not recover the reviewed inventory bytes')
    if receipt is not None:
        receipt.update(liveNormalizedSortedSha256=digest, liveRevision=vintage,
                       revisionFile=REVISION_FILE.name, revisionSha256=REVISION_SHA256,
                       replayedRevision=vintage != 'original')
    return canonical


def normalize_v3(data: bytes):
    """Remove transport metadata and reproduce the original column names and date convention."""
    reader = csv.reader(io.StringIO(data.decode('utf-8-sig'), newline=''))
    header = next(reader)
    field_names = ('State/Parent NTD ID|NTD ID|Agency Name|Reporter Type|Reporting Module|Group Plan Sponsor NTD ID|'
                   'Group Plan Sponsor Name|Primary Mode Served|Secondary Modes Served|Facility ID|Facility Type|'
                   'Facility Name|Street Address|City|State|ZIP Code|Latitude|Longitude|Non-Agency Mode Served|'
                   'Private Modes Served|Administrative/Maintenance Facility Flag|Passenger/Parking Facility Flag|'
                   'Square Feet|Number of Parking Spaces|Section of a Larger Facility|ADA Accessibility Flag|'
                   'Year Built or Reconstructed as New|Percent Agency Capital Responsibility|Cross Agency Facility Flag|'
                   'Condition Assessment Date|Condition Assessment|Separate Asset Flag|Notes|lat_long_geo_reference|'
                   'street_address_geo_reference').split('|')
    if header[:4] != [':id', ':version', ':created_at', ':updated_at'] or header[33:34] != ['condition_assessment_date']:
        raise ValueError('FTA v3 query columns have changed')
    months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
    rows = []
    for row in reader:
        values = row[4:]
        if len(values) != len(field_names):
            raise ValueError('FTA v3 query column count has changed')
        if values[29]:
            day = date.fromisoformat(values[29].split('T')[0])
            values[29] = f'{months[day.month - 1]} {day.day:02}, {day.year}'
        rows.append(values)
    return field_names, rows


def legacy_facility_csv(data: bytes, receipt=None) -> bytes:
    """Recreate the retired DOT export from the unformatted v3 query, then verify every byte."""
    fields, rows = normalize_v3(data)
    return reviewed_facilities(fields, rows, receipt)


BOUNDARY_NAME = 'ntd-2025-state-boundaries.zip'
BOUNDARY_URL = 'https://www2.census.gov/geo/tiger/GENZ2025/kml/cb_2025_us_state_500k.zip'
FACILITY_SOURCE_ID = 'fta-ntd-2025-facilities'
BOUNDARY_SOURCE_ID = 'census-2025-state-boundaries'
FACILITY_SHA256 = 'f3773b771a8fb5cfcd60f282e7663def650c47da70556d05b7358370afdfd2ad'
BOUNDARY_SHA256 = '4295a503ff47e6787adfb520ad6706557e41c2ce57ced5a134087f8e35143a02'
STATION_TYPES = {
    'At-Grade Fixed Guideway Station', 'Elevated Fixed Guideway Station',
    'Underground Fixed Guideway Station', 'Exclusive Platform Station',
    'Simple At-Grade Platform Station',
}
# Alaska, cable, commuter, heavy, inclined, light, monorail/automated guideway,
# streetcar, hybrid and other rail; RB is FTA-classified bus rapid transit.
MODES = {'AR', 'CC', 'CR', 'HR', 'IP', 'LR', 'MG', 'OR', 'SR', 'YR', 'RB'}
KNOWN_MODES = MODES | {'CB', 'DR', 'FB', 'MB', 'PB', 'TB', 'TR', 'VP'}
TRANSFER_CENTER = 'Bus Transfer Center'
OTHER_PASSENGER = 'Other, Passenger or Parking (describe in Notes)'
# All qualifying-mode rows in the mixed "Other" category were reviewed for 2025.
# Include whole boarding sites explicitly identified in facility names or notes.
# Omit parking/drop-off, retail, pedestrian access and support buildings.
OTHER_STATIONS = {
    '10176': 'Hillsboro MAX transfer center', '10212': 'Rose Quarter MAX transfer center',
    '18539': 'Beaverton MAX transfer center', '18540': 'Gateway MAX transfer center',
    '18541': 'Gresham Central MAX transfer center', '18543': 'N Lombard MAX transfer center',
    '18546': 'Willow Creek MAX transfer center', '10236': 'Tigard WES transfer center',
    '21573': 'Atlantic City Rail Terminal', '21578': 'Bloomfield open-cut station',
    '21680': 'Norfolk Street open-cut station', '21685': 'Park Avenue open-cut station',
    '6564': 'Lower incline boarding station', '6565': 'Upper incline boarding station',
    '3871': 'Memphis Central bus and streetcar station', '21243': 'Exclusive BRT platform at Junction',
    '440': 'Full BRT station at park and ride', '14865': 'Millennium terminal passenger station',
    '14894': 'Van Buren terminal passenger station', '14979': 'LaSalle terminal passenger station',
    '15008': 'Union terminal passenger station', '15034': 'Ogilvie terminal passenger station',
    '10481': 'Combined boarding transfer center and garage at Glory Road',
    '9108': 'San Jose Diridon station building', '9110': 'Santa Clara station depot',
    '9142': 'Fremont station building', '3903': 'Sycamore and Main bus/light rail transfer center',
}
# These records name support assets even though their structured class is a station or transfer center.
SUPPORT_ASSETS = {'7713', '11295', '11302', '11303', '11297', '11298', '11299'}
# The Oregon inventory explicitly splits transit centers and their namesake rail
# platforms across records. Raw addresses differ and some reporters omit coordinates.
SHARED_SITE_PAIRS = [('18539', '10144'), ('18540', '10165'), ('18541', '10168'),
                     ('18543', '17059'), ('18546', '10243')]
# These distinct Metra stations share a submitted address. The 12172 Bensenville
# lots (15634–15635) and 12191 Wood Dale lots (15636–15638) locate separate
# station-code clusters. Neither station point agrees with its own parking cluster.
METRA_DISTINCT_STATIONS = {'14940', '14941'}
GEO_EXCEPTIONS = {
    '18292': ('TN', frozenset({'TX'}), 'TX', 'El Paso, ZIP 79901, and coordinates agree on Texas'),
    '18294': ('TN', frozenset({'TX'}), 'TX', 'El Paso, ZIP 79901, and coordinates agree on Texas'),
    '21126': ('IL', frozenset({'IN'}), 'IL', 'Chicago address and ZIP agree on Illinois; omit erroneous Indiana point'),
    '7345': ('MA', frozenset(), 'MA', 'Plymouth MA street address; point off generalized coastline'),
}
MODE_FIELDS = ('Primary Mode Served', 'Secondary Modes Served', 'Non-Agency Mode Served')
FIELDS = {'Facility ID', 'Facility Type', 'Facility Name', 'State', 'City', 'Street Address',
          'Latitude', 'Longitude', 'Passenger/Parking Facility Flag', 'Notes', *MODE_FIELDS}
INACTIVE = re.compile(r'(?:^|[.!]\s*|\b(?:station|facility|asset)\s+)(?:(?:is|was|has been)\s+)?'
                      r'(?:no longer in service|out of service|not in service|temporarily closed|'
                      r'permanently closed|closed since|currently inactive|not yet open)\b|'
                      r'\b(?:proposed|future|planned)\s+(?:passenger\s+)?station\b', re.I)


def read_boundaries(data):
    """Read state polygons, including islands and holes, from Census KML."""
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        root = ET.fromstring(archive.read('cb_2025_us_state_500k.kml'))
    polygons = []
    for place in root.findall('.//{*}Placemark'):
        state = place.findtext(".//{*}SimpleData[@name='STUSPS']")
        for polygon in place.findall('.//{*}Polygon'):
            rings = []
            for coordinates in polygon.findall('.//{*}coordinates'):
                rings.append([tuple(map(float, pt.split(',')[:2])) for pt in coordinates.text.split()])
            xs, ys = zip(*rings[0])
            polygons.append((state, (min(xs), min(ys), max(xs), max(ys)), rings))
    return polygons


def in_ring(x, y, points):
    inside = False
    px, py = points[-1]
    for nx, ny in points:
        if (ny > y) != (py > y) and x < (px - nx) * (y - ny) / (py - ny) + nx:
            inside = not inside
        px, py = nx, ny
    return inside


def states_at_point(point, boundaries):
    x, y = point
    return {state for state, (west, south, east, north), rings in boundaries
            if west <= x <= east and south <= y <= north and in_ring(x, y, rings[0])
            and not any(in_ring(x, y, hole) for hole in rings[1:])}


def state_from_point(point, boundaries):
    if point is None:
        raise ValueError('Station is missing both its physical state and coordinates')
    states = states_at_point(point, boundaries)
    if len(states) != 1:
        raise ValueError(f'Station coordinates {point} have no unique state in the Census boundary file')
    return states.pop()


def station_site_count(rows):
    """Collapse shared addresses and near-coincident reported station coordinates within a state."""
    parents = list(range(len(rows)))

    def root(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    addresses = {}
    # Reported station coordinates only. Address geocodes can place an entire
    # street at the same point. The 50 m matching tolerance is unrelated to TOD proximity.
    located_sites = []
    for index, (row, point) in enumerate(rows):
        city = ' '.join(row['City'].casefold().split())
        address = ' '.join(re.findall(r'\w+', row['Street Address'].casefold()))
        if row['Facility ID'] == '14941':
            address = ''  # Wood Dale was given the Bensenville address.
        if city and re.match(r'^\d+\s+.*[a-z]', address):
            previous = addresses.setdefault((city, address), index)
            parents[root(index)] = root(previous)
        if point is None or row['Facility ID'] in METRA_DISTINCT_STATIONS:
            continue
        lon, lat = point
        # Chord distance on a sphere is effectively equal to surface distance at 50 m.
        earth_radius_m = 6371008.8
        lon, lat = math.radians(lon), math.radians(lat)
        xyz = (earth_radius_m * math.cos(lat) * math.cos(lon),
               earth_radius_m * math.cos(lat) * math.sin(lon), earth_radius_m * math.sin(lat))
        for previous, other_xyz in located_sites:
            if math.dist(xyz, other_xyz) <= 50:
                parents[root(index)] = root(previous)
        located_sites.append((index, xyz))
    indices = {row['Facility ID']: i for i, (row, _) in enumerate(rows)}
    for a, b in SHARED_SITE_PAIRS:
        if a in indices and b in indices:
            parents[root(indices[a])] = root(indices[b])
    return len({root(i) for i in range(len(rows))})


def summarize(data, boundaries, states):
    reader = csv.DictReader(io.StringIO(data.decode('utf-8-sig'), newline=''))
    if not FIELDS.issubset(reader.fieldnames or []):
        raise ValueError('Unexpected NTD facility CSV schema')
    inventory, station_rows, seen_ids = Counter(), defaultdict(list), set()
    valid_states = set(states) | {state for state, _, _ in boundaries}
    from_coordinates = Counter()
    by_type, candidates_by_type, geo_decisions = Counter(), Counter(), {}
    inactive = 0
    for row in reader:
        facility_id = row['Facility ID']
        if not facility_id or facility_id in seen_ids:
            raise ValueError(f'Missing or duplicate NTD facility ID {facility_id!r}')
        seen_ids.add(facility_id)
        state = row['State'].strip().upper()
        if state:
            if state not in valid_states:
                raise ValueError(f'Unknown NTD facility state {state!r}')
            inventory[state] += 1
        modes = {item.strip().split('/')[0] for field in MODE_FIELDS for item in row[field].split(',')}
        unknown = modes - KNOWN_MODES - {''}
        if unknown:
            raise ValueError(f'Unknown mode codes at facility {facility_id}: {sorted(unknown)}')
        if not modes & MODES:
            continue
        category = row['Facility Type']
        if row['Passenger/Parking Facility Flag'] == '1':
            candidates_by_type[category] += 1
        if facility_id in SUPPORT_ASSETS:
            continue
        if category not in STATION_TYPES | {TRANSFER_CENTER} and not (category == OTHER_PASSENGER and facility_id in OTHER_STATIONS):
            continue
        if row['Passenger/Parking Facility Flag'] != '1':
            raise ValueError(f'Station {facility_id} lacks the required passenger facility flag')
        if INACTIVE.search(row['Facility Name']) or INACTIVE.search(row['Notes']):
            inactive += 1
            continue
        if bool(row['Longitude']) != bool(row['Latitude']):
            raise ValueError(f'Incomplete coordinates for NTD facility {facility_id}')
        point = ((float(row['Longitude']), float(row['Latitude']))
                 if row['Latitude'] and row['Longitude'] else None)
        if point and not (-180 <= point[0] <= 180 and -90 <= point[1] <= 90):
            raise ValueError(f'Invalid coordinates for NTD facility {facility_id}')
        if not state:
            state = state_from_point(point, boundaries)
            from_coordinates[state] += 1
        elif point and boundaries:
            located = states_at_point(point, boundaries)
            if located != {state}:
                decision = GEO_EXCEPTIONS.get(facility_id)
                if not decision or (state, located) != decision[:2]:
                    raise ValueError(f'Unreviewed NTD state conflict at {facility_id}: {state} vs {sorted(located)}')
                state = decision[2]
                geo_decisions[facility_id] = decision[3]
                if located != {state}:
                    point = None
        if state in states:
            station_rows[state].append((row, point))
            by_type[category] += 1

    missing = set(states) - inventory.keys()
    if missing:
        raise ValueError(f'NTD inventory lacks physical-state coverage for {sorted(missing)}')
    rows = {state: {'majorTransitStops': station_site_count(station_rows[state])} for state in states}
    quality = {
        'facilityInventoryRows': len(seen_ids),
        'facilitiesWithReportedState': {state: inventory[state] for state in states},
        'qualifyingStationRowsByState': {state: len(station_rows[state]) for state in states},
        'stationRowsAssignedByPoint': dict(sorted(from_coordinates.items())),
        'inactiveRecordsExcluded': inactive,
        'qualifyingModePassengerRowsByTypeBeforeReview': dict(sorted(candidates_by_type.items())),
        'includedStationRowsByType': dict(sorted(by_type.items())),
        'reviewedStateConflicts': dict(sorted(geo_decisions.items())),
        'reviewedDistinctStations': {'14940 and 14941': 'Distinct Metra codes 12172 (Bensenville) and '
                                    '12191 (Wood Dale) have separate parking clusters in records 15634–15638. '
                                    'Omit the copied Wood Dale address and both inconsistent station points from site matching.'},
        'qualifyingStationRows': sum(len(station_rows[state]) for state in states),
        'stationSites': sum(row['majorTransitStops'] for row in rows.values()),
        'zeroStates': sorted(state for state in states if not rows[state]['majorTransitStops']),
    }
    return rows, quality


def acquire(get_source, source_metadata, states, offline):
    facilities = get_source(FACILITY_URL, FACILITY_NAME, offline)
    boundaries = get_source(BOUNDARY_URL, BOUNDARY_NAME, offline)
    for name, data, expected in ((FACILITY_NAME, facilities, FACILITY_SHA256), (BOUNDARY_NAME, boundaries, BOUNDARY_SHA256)):
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f'{name} differs from the reviewed 2025 release; re-audit station IDs and geographies')
    rows, quality = summarize(facilities, read_boundaries(boundaries), states)
    # The reviewed national portal release contains 14,961 distinct facility records.
    # This prevents a partial CSV export from generating plausible-looking zeros.
    if quality['facilityInventoryRows'] != 14961:
        raise ValueError('NTD inventory row count changed from 14,961; verify the public release before use')
    sources = [
        {'id': FACILITY_SOURCE_ID, 'url': FACILITY_URL, 'title': 'FTA 2025 National Transit Database Facility Inventory',
         'vintage': 'NTD report year 2025', 'license': 'Public Domain U.S. Government',
         'geography_level': 'facility location aggregated to state', 'units': 'reported station sites',
         'outcome': 'Passenger station facilities serving rail or FTA-classified bus rapid transit',
         'quality_flags': [
             'Includes rail/BRT fixed-guideway or platform facilities, transfer centers and reviewed mixed-category boarding sites. '
             'Uses primary, secondary or non-agency mode. Motorbus-only facilities, parking-only and support assets are excluded.',
             'Same numbered address and city or reported coordinates within 50 m link records within each state. '
             'Five explicitly identified Oregon transfer centers are linked to their namesake platforms. '
             'Shared platforms can remain separate, and close but distinct stations can merge.',
             'Reporting-year inventory has no systematic service-status or frequency field. Explicit closure and inactivity notes are screened.',
             'A zero means no qualifying reported site. Unreported stops and ordinary motorbus service remain outside the measure.',
             'The 0.5-mile planning radius is an assumption. The inventory measures neither land nor homes within station areas.',
         ], **source_metadata(FACILITY_NAME, facilities)},
        {'id': BOUNDARY_SOURCE_ID, 'url': BOUNDARY_URL, 'title': 'Census cartographic boundaries for states and equivalents',
         'vintage': '2025, 1:500,000 KML', 'license': 'US federal government geographic data; public domain',
         'geography_level': 'state', 'units': 'longitude and latitude degrees',
         'outcome': 'Physical-state assignment and cross-check for qualifying geolocated station records',
         'quality_flags': ['Four physical-state/coordinate conflicts were resolved using the facility address. '
                           'Generalized boundaries can omit shoreline points. See reviewedStateConflicts.'],
         **source_metadata(BOUNDARY_NAME, boundaries)},
    ]
    return rows, sources, quality
