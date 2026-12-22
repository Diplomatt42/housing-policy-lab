"""Reconcile BPS reported columns and run the public acquisition test suite."""
import csv
import json
import sys
import unittest
from pathlib import Path
from acquire_data import RAW, ROOT, STATES


def test_cases(suite):
    for case in suite:
        if isinstance(case, unittest.TestSuite):
            yield from test_cases(case)
        else:
            yield case


if __name__ == '__main__':
    fresh = '--federal' in sys.argv
    if fresh:
        expected = json.loads((ROOT / 'maps-v3/src/beyond-reported.json').read_text(encoding='utf8'))
        fips = {code: key for key, (code, name) in STATES.items()}
        computed = {}
        with (RAW / 'st2025a.txt').open(encoding='utf-8-sig', newline='') as stream:
            for row in csv.reader(stream):
                if len(row) < 28 or row[0] != '202599' or row[1] not in fips:
                    continue
                key = fips[row[1]]
                if key in computed:
                    raise ValueError('Duplicate state ' + key)
                computed[key] = sum(int(row[i]) - int(row[i+12]) for i in (6,9,12,15))
        if computed != expected or len(computed) != 51:
            raise ValueError('Recheck annual all-unit versus reported differences')
        print('Matched 51 BPS published-minus-reported differences.')
    discovered = unittest.defaultTestLoader.discover(str(Path(__file__).parent), pattern='test_acquire*.py')
    tests = list(test_cases(discovered))
    selected = [case for case in tests if fresh or not getattr(getattr(case, case._testMethodName), 'input_group', '')]
    print(f'Running {len(selected)} of {len(tests)} source tests. Use --federal after acquisition for all tests.')
    result = unittest.TextTestRunner(verbosity=1).run(unittest.TestSuite(selected))
    sys.exit(0 if selected and result.wasSuccessful() else 1)
