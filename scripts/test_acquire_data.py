"""Meaningful parser checks; synthetic ACS fixtures are only for tests.

Run: python -m unittest discover -s scripts -p 'test_*.py'
"""
import csv
import io
import json
import unittest
from test_inputs import requires_inputs
from unittest.mock import patch
from decimal import Decimal

from acquire_data import (parse_acs, parse_bps, parse_market_acs, parse_fhfa, fhfa_master_state_tsv,
                          acquire_fhfa, check_bps_flatfile, column_number, ROOT, STATES, get_source)


def acs_fixture(overrides=None, duplicate=False, omit=None):
    fields = ['GEO_ID', 'B25024_E002', 'B25024_E003', 'B25024_M002', 'B25024_M003']
    stream = io.StringIO()
    writer = csv.DictWriter(stream, fieldnames=fields, delimiter='|')
    writer.writeheader()
    for fips, _ in STATES.values():
        if fips == omit:
            continue
        row = dict(zip(fields, [f'0400000US{fips}', '80', '20', '3', '4']))
        if fips == '27' and overrides:
            row.update(overrides)
        writer.writerow(row)
        if fips == '27' and duplicate:
            writer.writerow(row)
    return stream.getvalue().encode()


def market_fixture(total='100', occupied='90', vacant='10', value='300000', rent='1200'):
    tables = {}
    for table, fields, values in [
        ('b25002', ['E001', 'E002', 'E003'], [total, occupied, vacant]),
        ('b25077', ['E001'], [value]), ('b25064', ['E001'], [rent]),
    ]:
        rows = ['|'.join(['GEO_ID'] + [table.upper() + '_' + f for f in fields])]
        rows += ['|'.join([f'0400000US{fips}'] + values) for fips, _ in STATES.values()]
        tables[table] = ('\n'.join(rows) + '\n').encode()
    return tables


def hpi_fixture(omit=None, duplicate=False, index='200'):
    rows = ['state\tyr\tqtr\tindx_nsa\tindx_sa\twarning']
    for state in STATES:
        for year in (2020, 2025):
            for quarter in range(1, 5):
                if (state, year, quarter) == omit:
                    continue
                value = '100' if year == 2020 else index
                rows.append(f'{state}\t{year}\t{quarter}\t{value}\t1\t')
    if duplicate:
        rows.append(rows[1])
    return ('\n'.join(rows) + '\n').encode()


class AcquisitionTests(unittest.TestCase):
    def test_acs_aggregation_and_moe_independent_3_4_5_example(self):
        values = parse_acs(acs_fixture())['MN']
        self.assertEqual(values['value'], 100)
        self.assertEqual(values['moe90'], 5)
        self.assertEqual(values['detached'], 80)

    def test_zero_is_retained(self):
        values = parse_acs(acs_fixture({'B25024_E002': '0', 'B25024_E003': '0'}))['MN']
        self.assertEqual(values['value'], 0)

    def test_suppression_is_rejected_not_zeroed(self):
        with self.assertRaises(ValueError):
            parse_acs(acs_fixture({'B25024_E002': '-666666666'}))

    def test_missing_state_is_rejected(self):
        with self.assertRaises(ValueError):
            parse_acs(acs_fixture(omit='27'))

    def test_missing_value_is_rejected(self):
        with self.assertRaises(ValueError):
            parse_acs(acs_fixture({'B25024_M002': ''}))

    def test_duplicate_state_is_rejected(self):
        with self.assertRaises(ValueError):
            parse_acs(acs_fixture(duplicate=True))

    def test_column_address(self):
        self.assertEqual(column_number('AA72'), 27)
        self.assertEqual(column_number('P72'), 16)

    @requires_inputs('federal')
    def test_real_bps_frozen_published_controls_and_coverage(self):
        rows = parse_bps((ROOT / 'data/raw/state_history.xlsx').read_bytes())
        self.assertEqual(rows['MN'][2025]['total'], 20947)
        self.assertEqual(rows['CA'][2025]['total'], 103856)
        self.assertEqual(rows['TX'][2025]['total'], 210217)
        self.assertEqual(sum(len(years) for years in rows.values()), 816)
        self.assertEqual(len(rows), 51)
        self.assertIn('DC', rows)

    def test_market_units_and_occupancy_denominator(self):
        market = parse_market_acs(market_fixture())['MN']
        self.assertEqual(market['medianHomeValue'], 300000)
        self.assertEqual(market['medianGrossRent'], 1200)
        self.assertEqual(market['vacancyRate'], 0.1)

    def test_market_rejects_inconsistent_occupancy(self):
        with self.assertRaises(ValueError):
            parse_market_acs(market_fixture(occupied='91'))

    def test_market_rejects_suppressed_price(self):
        with self.assertRaises(ValueError):
            parse_market_acs(market_fixture(value='-666666666'))

    def test_market_rejects_zero_denominator(self):
        with self.assertRaises(ValueError):
            parse_market_acs(market_fixture(total='0', occupied='0', vacant='0'))

    def test_hpi_cumulative_fraction_not_percent_or_annualized(self):
        values = parse_fhfa(hpi_fixture())['MN']
        self.assertEqual(values, {'hpiStart': 100, 'hpiEnd': 200, 'hpiFiveYearChange': 1})

    def test_hpi_declines_are_valid(self):
        self.assertAlmostEqual(parse_fhfa(hpi_fixture(index='90'))['MN']['hpiFiveYearChange'], -0.1)

    def test_hpi_rejects_partial_endpoints(self):
        with self.assertRaises(ValueError):
            parse_fhfa(hpi_fixture(omit=('DC', 2025, 4)))

    def test_hpi_rejects_duplicate_quarters(self):
        with self.assertRaises(ValueError):
            parse_fhfa(hpi_fixture(duplicate=True))

    def test_hpi_rejects_nonfinite_or_nonpositive_index(self):
        for value in ('NaN', 'inf', '0', '-1'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_fhfa(hpi_fixture(index=value))

    def test_offline_never_uses_network(self):
        with patch('acquire_data.urllib.request.urlopen', side_effect=AssertionError('network attempted')):
            with self.assertRaises(FileNotFoundError):
                get_source('https://example.invalid/no-network', '__missing_offline_test__.dat', True)

    def test_master_csv_selects_only_state_quarterly_purchase_only_traditional_nsa(self):
        fields = ['hpi_type', 'hpi_flavor', 'frequency', 'level', 'place_id', 'yr', 'period', 'index_nsa', 'index_sa']
        stream = io.StringIO()
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        for row in csv.DictReader(io.StringIO(hpi_fixture().decode()), delimiter='\t'):
            base = dict(zip(fields, ['traditional', 'purchase-only', 'quarterly', 'State', row['state'],
                                     row['yr'], row['qtr'], row['indx_nsa'], '999']))
            writer.writerow(base)
            for key, wrong in [('hpi_type', 'developmental'), ('hpi_flavor', 'all-transactions'),
                               ('frequency', 'monthly'), ('level', 'MSA')]:
                writer.writerow(base | {key: wrong, 'index_nsa': '9999'})
        actual = parse_fhfa(fhfa_master_state_tsv(stream.getvalue().encode()))
        self.assertEqual(actual['MN'], {'hpiStart': 100, 'hpiEnd': 200, 'hpiFiveYearChange': 1})
        self.assertEqual(len(actual), 51)

    def test_master_csv_schema_drift_rejected(self):
        with self.assertRaises(ValueError):
            fhfa_master_state_tsv(b'<html>Access denied</html>')

    @requires_inputs('federal')
    def test_real_bps_flatfile_detects_adjacent_column_unit_error(self):
        content = (ROOT / 'data/raw/st2025a.txt').read_bytes()
        release = json.loads((ROOT / 'data/states.json').read_text(encoding='utf-8'))
        permits = {state['id']: {r['year']: r for r in state['permits']} for state in release['states']}
        self.assertEqual(check_bps_flatfile(content, permits), 204)
        permits['CA'][2025]['two'] *= 1000
        with self.assertRaises(ValueError):
            check_bps_flatfile(content, permits)

    @requires_inputs('federal')
    def test_real_hpi_decimal_recalculation_all_states(self):
        content = (ROOT / 'data/raw/hpi_po_state.txt').read_bytes()
        parsed = parse_fhfa(content)
        # Independent decimal arithmetic directly from source rows; avoids parser's float summation.
        rows = list(csv.DictReader(io.StringIO(content.decode()), delimiter='\t'))
        for state in STATES:
            sums = [sum(Decimal(r['indx_nsa']) for r in rows if r['state'] == state and r['yr'] == year)
                    for year in ('2020', '2025')]
            expected = sums[1] / sums[0] - 1
            self.assertAlmostEqual(parsed[state]['hpiFiveYearChange'], float(expected), places=12)

    def test_offline_fhfa_fallback_handles_missing_and_malformed_csv(self):
        for primary in [FileNotFoundError('test fixture'), b'wrong header', b'hpi_type,hpi_flavor,frequency,level,place_id,yr,period,index_nsa\n']:
            with self.subTest(primary=primary), patch('acquire_data.get_source', side_effect=[primary, hpi_fixture()]) as source:
                name, _, _, _, endpoints, reason = acquire_fhfa(True)
                self.assertEqual(name, 'hpi_po_state.txt')
                self.assertIn('official state TXT used', reason)
                self.assertEqual(set(endpoints), set(STATES))
                self.assertEqual([call.args[1:] for call in source.call_args_list],
                                 [('hpi_master.csv', True), ('hpi_po_state.txt', True)])

    def test_release_tiers_and_complete_market_fields(self):
        release = json.loads((ROOT / 'data/states.json').read_text(encoding='utf-8'))
        self.assertEqual({r['id'] for r in release['states']}, set(STATES))
        tier_two = {r['id'] for r in release['states'] if r['dataTier'] == 2}
        self.assertEqual(tier_two, {'CA', 'OR', 'TX', 'WA', 'CO'})
        for state in release['states']:
            self.assertEqual(len(state['permits']), 16)
            self.assertTrue(all(isinstance(v, (float, int)) for v in state['market'].values()))
            self.assertEqual(set(state['market']), {'medianHomeValue', 'medianGrossRent', 'totalHousingUnits',
                                                   'vacantHousingUnits', 'vacancyRate', 'hpiStart', 'hpiEnd', 'hpiFiveYearChange'})


if __name__ == '__main__':
    unittest.main()
