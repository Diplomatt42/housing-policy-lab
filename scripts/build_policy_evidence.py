"""Project the corrected source event into the frozen, nonnumerical policy screen."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data'
SOURCE = 'release_inputs/wa_parking.json'
POLICY = 'wa-parking-sb5184-2025'
# Hash of the original curated screen with this one source_locator blanked.
OTHER_FIELDS = '58fb173e0fd144a6388913299c45f6df47b347e00dad0858c5cfa99b8b934d88'


def project_event(screen, source):
    """Keep the historical input list intact. Pin the independent source correction separately."""
    review = json.loads(source)
    event = review['event']
    rows = [e for e in screen['states']['WA']['events'] if e['policy_id'] == POLICY]
    if len(rows) != 1 or event['policy_id'] != POLICY or event['state'] != 'WA':
        raise ValueError('Expected exactly one Washington parking event')
    row = rows[0]
    if event['source_url'] != row['sourceUrl'] or event['effective_date'] != row['effective_date']:
        raise ValueError('The reviewed Washington source or effective date changed')
    row['source_locator'] = ''
    screen.pop('citationReview', None)
    unchanged = (json.dumps(screen, indent=2) + '\n').encode()
    if hashlib.sha256(unchanged).hexdigest() != OTHER_FIELDS:
        raise ValueError('Fields beyond the approved citation changed in the frozen policy screen')
    for item in review['codification']:
        if item['rcw'] not in event['source_locator'] or not item['url'].endswith('=' + item['rcw']):
            raise ValueError('The parking citation and codification links disagree')
    row['source_locator'] = event['source_locator']
    screen['citationReview'] = {'file': SOURCE, 'sha256': hashlib.sha256(source).hexdigest(),
                                'policyId': POLICY, 'verifiedOn': review['verifiedOn'],
                                'codification': review['codification'],
                                'scope': 'Locator only. Historical observation dates and policy status preserved.'}
    return screen


def update_screen(data=DATA):
    path = data / 'state_tier_evidence.json'
    screen = project_event(json.loads(path.read_bytes()), (data / SOURCE).read_bytes())
    content = (json.dumps(screen, indent=2) + '\n').encode()
    if path.read_bytes() != content:
        path.write_bytes(content)
    return screen


if __name__ == '__main__':
    print(json.dumps(update_screen()['citationReview'], indent=2))
