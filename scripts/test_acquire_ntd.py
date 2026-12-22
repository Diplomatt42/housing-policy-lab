import csv
import io
import unittest
from test_inputs import requires_inputs

from acquire_data import RAW, STATES, get_source, source_metadata
from acquire_ntd import (BOUNDARY_NAME, FACILITY_NAME, FIELDS, OTHER_PASSENGER, acquire, read_boundaries,
                         state_from_point, summarize)


def station(identifier, **fields):
    return {'Facility ID': str(identifier), 'Facility Name': 'Example', 'Facility Type': 'Exclusive Platform Station',
            'Primary Mode Served': 'LR/DO', 'State': 'MN', 'Passenger/Parking Facility Flag': '1', **fields}


def export(*rows):
    stream = io.StringIO(newline='')
    writer = csv.DictWriter(stream, fieldnames=sorted(FIELDS))
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


class NtdTests(unittest.TestCase):
    def test_mode_and_station_type_are_both_required(self):
        records = [
            station(1), station(2, **{'Primary Mode Served': 'MB/PT', 'Secondary Modes Served': 'CB/DO, RB/PT'}),
            station(3, **{'Primary Mode Served': '', 'Non-Agency Mode Served': 'HR'}),
            station(4, **{'Primary Mode Served': 'MB/DO'}), station(5, Notes='Station closed since 2019'),
        ]
        for index, category in enumerate(('Bus Transfer Center', 'Surface Parking Lot', 'Parking Structure',
                                          'Administrative Office / Sales Office', 'Vehicle Storage Facility'), 6):
            records.append(station(index, **{'Facility Type': category, 'Primary Mode Served': 'MB/DO' if index == 6 else 'LR/DO'}))
        rows, quality = summarize(export(*records), [], ['MN'])
        self.assertEqual(rows['MN']['majorTransitStops'], 3)
        self.assertEqual(quality['inactiveRecordsExcluded'], 1)

    def test_transfer_centers_reviewed_boarding_sites_and_support_assets(self):
        records = [
            station(1, **{'Facility Type': 'Bus Transfer Center', 'Primary Mode Served': 'RB/DO'}),
            station(2, **{'Facility Type': 'Bus Transfer Center', 'Primary Mode Served': 'MB/DO'}),
            station('21578', **{'Facility Type': OTHER_PASSENGER}),
            station('21243', **{'Facility Type': OTHER_PASSENGER, 'Primary Mode Served': 'RB/DO'}),
            station('19963', **{'Facility Type': OTHER_PASSENGER, 'Facility Name': 'Rose Quarter Concessions Building'}),
            station('11298', **{'Facility Type': 'Bus Transfer Center', 'Facility Name': 'Escondido Transit Center RstRm'}),
            station(3, **{'Facility Type': 'Surface Parking Lot', 'Primary Mode Served': 'RB/PT'}),
        ]
        rows, _ = summarize(export(*records), [], ['MN'])
        self.assertEqual(rows['MN']['majorTransitStops'], 3)

    def test_station_closure_language_excludes_plans_and_preserves_equipment_closures(self):
        records = [station(1, Notes='Station is temporarily closed.'),
                   station(2, Notes='Elevator is temporarily closed.'),
                   station(3, Notes='Station remains open. Elevator out of service.'),
                   station(4, **{'Facility Name': 'Proposed station at Center Street'}),
                   station(5, Notes='A new elevator is under construction.')]
        rows, quality = summarize(export(*records), [], ['MN'])
        self.assertEqual(rows['MN']['majorTransitStops'], 3)
        self.assertEqual(quality['inactiveRecordsExcluded'], 2)

    def test_link_addresses_and_near_coordinates_but_skip_generic_street_names(self):
        records = [
            station(1, City='Minneapolis', **{'Street Address': '335 5th Street N'}),
            station(2, City='MINNEAPOLIS', Latitude='45', Longitude='-93', **{'Street Address': '335 5th Street N.'}),
            station(3, Latitude='45.0001', Longitude='-93'),
            station(4, Latitude='45.002', Longitude='-93'),
            station(5, City='Minneapolis', **{'Street Address': 'Transit Way'}),
            station(6, City='Minneapolis', **{'Street Address': 'Transit Way'}),
        ]
        for order in (records, list(reversed(records))):
            rows, quality = summarize(export(*order), [], ['MN'])
            self.assertEqual(quality['qualifyingStationRows'], 6)
            self.assertEqual(rows['MN']['majorTransitStops'], 4)

    def test_physical_state_fallback_honors_boundary_and_holes(self):
        outside = [(0, 0), (4, 0), (4, 4), (0, 4), (0, 0)]
        hole = [(2, 2), (3, 2), (3, 3), (2, 3), (2, 2)]
        boundaries = [('WY', (0, 0, 4, 4), [outside, hole])]
        records = [station(1, State='WY', **{'Facility Type': 'Bus Transfer Center', 'Primary Mode Served': 'MB/DO'}),
                   station(2, State='', Latitude='1', Longitude='1'), station(3)]
        rows, quality = summarize(export(*records), boundaries, ['WY', 'MN'])
        self.assertEqual(rows['WY']['majorTransitStops'], 1)
        self.assertEqual(quality['stationRowsAssignedByPoint'], {'WY': 1})
        for point in ((2.5, 2.5), (6, 6), None):
            with self.assertRaises(ValueError):
                state_from_point(point, boundaries)

    def test_metra_stations_with_distinct_codes_and_parking_clusters_remain_separate(self):
        common = {'City': 'Bensenville', 'State': 'IL', 'Street Address': '110 W. Main St.'}
        records = [station('14940', **common, Latitude='41.94176', Longitude='-87.88404'),
                   station('14941', **common, Latitude='41.957', Longitude='-87.94182')]
        rows, _ = summarize(export(*records), [], ['IL'])
        self.assertEqual(rows['IL']['majorTransitStops'], 2)

    def test_coverage_required_before_zero(self):
        records = [station(1), station(2, State='WY', **{'Facility Type': 'Bus Transfer Center', 'Primary Mode Served': 'MB/DO'})]
        rows, _ = summarize(export(*records), [], ['MN', 'WY'])
        self.assertEqual(rows['WY']['majorTransitStops'], 0)
        with self.assertRaisesRegex(ValueError, 'coverage'):
            summarize(export(*records), [], ['MN', 'WY', 'ND'])
        with self.assertRaisesRegex(ValueError, 'Unknown NTD facility state'):
            summarize(export(station(1, State='MY')), [], ['MN'])

    def test_reject_schema_duplicates_and_invalid_coordinates(self):
        for data in (b'Facility ID\n1\n', export(station(1), station(1)), export(station(1, Longitude='300', Latitude='40'))):
            with self.assertRaises(ValueError):
                summarize(data, [], ['MN'])
        with self.assertRaisesRegex(ValueError, 'Unknown mode'):
            summarize(export(station(1, **{'Primary Mode Served': 'ZZ/DO'})), [], ['MN'])

    def test_unreviewed_geographic_conflict_fails_and_changed_input_hash_refuses_exceptions(self):
        ring = [(0, 0), (4, 0), (4, 4), (0, 4), (0, 0)]
        with self.assertRaisesRegex(ValueError, 'Unreviewed NTD state conflict'):
            summarize(export(station(1, Longitude='1', Latitude='1')), [('TX', (0, 0, 4, 4), [ring])], ['MN'])
        with self.assertRaisesRegex(ValueError, 'differs from the reviewed'):
            acquire(lambda *_: b'revised release', source_metadata, STATES, True)

    @requires_inputs('federal')
    def test_national_release_counts(self):
        rows, sources, quality = acquire(get_source, source_metadata, STATES, True)
        self.assertEqual(set(rows), set(STATES))
        self.assertEqual({s: rows[s]['majorTransitStops'] for s in ('MN', 'CA', 'TX', 'WY', 'ND', 'IA', 'AL', 'CO')},
                         {'MN': 54, 'CA': 568, 'TX': 176, 'WY': 0, 'ND': 0, 'IA': 0, 'AL': 3, 'CO': 89})
        self.assertEqual(rows['IL']['majorTransitStops'], 396)
        self.assertEqual(quality['stationSites'], 4128)
        self.assertEqual(sum(quality['stationRowsAssignedByPoint'].values()), 801)
        self.assertEqual(set(quality['reviewedStateConflicts']), {'18292', '18294', '21126', '7345'})
        self.assertEqual(len(sources), 2)

    @requires_inputs('federal')
    def test_actual_brt_centers_and_cross_state_corrections(self):
        fields = {'637', '20316', '20317', '13552', '13559', '13561', '18292', '18294', '21126', '7345'}
        data = (RAW / FACILITY_NAME).read_text(encoding='utf-8-sig')
        records = [{k: r[k] for k in FIELDS} for r in csv.DictReader(io.StringIO(data)) if r['Facility ID'] in fields]
        self.assertEqual(len(records), len(fields))
        records.append(station('TX-facility', State='TX', **{'Primary Mode Served': 'MB/DO'}))
        boundaries = read_boundaries((RAW / BOUNDARY_NAME).read_bytes())
        states = ['AL', 'CO', 'TN', 'TX', 'IL', 'MA']
        rows, _ = summarize(export(*records), boundaries, states)
        self.assertEqual([rows[s]['majorTransitStops'] for s in states], [3, 3, 0, 2, 1, 1])


if __name__ == '__main__':
    unittest.main()
