"""BLS source controls and failure modes for the May 2025 state release."""
import unittest
from test_inputs import requires_inputs

import acquire_bls as bls
from acquire_data import RAW, STATES, get_source, source_metadata


def observations():
    state = dict(AREA='27', PRIM_STATE='MN', AREA_TYPE='2', NAICS='000000', OWN_CODE='1235')
    total = dict(state, OCC_CODE=bls.TOTAL, O_GROUP='total', TOT_EMP='10000',
                 H_MEDIAN='20', JOBS_1000='1000')
    major = dict(state, OCC_CODE=bls.CONSTRUCTION, O_GROUP='major', TOT_EMP='400',
                 H_MEDIAN='35', JOBS_1000='40.003')
    return total, major


class OEWSTests(unittest.TestCase):
    def test_formulas_and_reported_rate_rounding(self):
        rows = bls.workforce_measures(observations(), {'MN': STATES['MN']})
        self.assertEqual(rows['MN'], dict(medianHourlyWage=35, employment=400,
                                          totalEmployment=10000, workforceShare=0.04, wageIndex=1))

    def test_reject_missing_or_duplicate_occupations(self):
        total, major = observations()
        for rows in ([major], [total], [total, major, major], [total, total, major]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                bls.workforce_measures(rows, {'MN': STATES['MN']})

    def test_reject_suppressed_median_or_jobs_and_impossible_denominators(self):
        for field, value, which in [('H_MEDIAN', '*', 1), ('TOT_EMP', '**', 1), ('TOT_EMP', '', 0),
                                    ('TOT_EMP', '0', 0), ('TOT_EMP', '50', 0), ('TOT_EMP', '10.5', 1),
                                    ('H_MEDIAN', 'NaN', 1), ('JOBS_1000', '0.04', 1)]:
            rows = observations()
            rows[which][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                bls.workforce_measures(rows, {'MN': STATES['MN']})

    def test_reject_wrong_state_industry_or_ownership(self):
        for field, value in [('AREA', '06'), ('AREA_TYPE', '4'), ('NAICS', '230000'),
                             ('OWN_CODE', '5'), ('O_GROUP', 'detailed')]:
            rows = observations()
            rows[1][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                bls.workforce_measures(rows, {'MN': STATES['MN']})

    def test_refuse_changed_source_before_parsing(self):
        with self.assertRaisesRegex(ValueError, 'checksum changed'):
            bls.acquire(lambda *_: b'unaudited revision', source_metadata, STATES, True)

    @requires_inputs('federal')
    def test_cached_release_state_controls(self):
        rows, sources, quality = bls.acquire(get_source, source_metadata, STATES, True)
        self.assertEqual(set(rows), set(STATES))
        self.assertEqual(quality['jobsPerThousandChecks'], 51)
        self.assertEqual(len(sources), 1)
        self.assertEqual(sources[0]['sha256'], bls.SHA256)
        controls = {'MN': (34.90, 122450, 2949820), 'CA': (34.46, 672770, 18213700),
                    'TX': (23.64, 674000, 14071160), 'WY': (28.73, 25520, 280740),
                    'IA': (28.59, 70570, 1559240)}
        for postal, (wage, jobs, all_jobs) in controls.items():
            with self.subTest(postal=postal):
                row = rows[postal]
                self.assertEqual((row['medianHourlyWage'], row['employment'], row['totalEmployment']),
                                 (wage, jobs, all_jobs))
                self.assertAlmostEqual(row['workforceShare'], jobs / all_jobs)
                self.assertAlmostEqual(row['wageIndex'], wage / 34.90)
