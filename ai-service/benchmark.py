"""Local, CPU-only measurement of two Python calls (no claims about .NET/SQL/network)."""
from concurrent.futures import ThreadPoolExecutor
from math import ceil
from statistics import median
from time import perf_counter
import os
import httpx

from tests.test_gateway import CATALOG, SCENARIOS


def measure(client, index):
    question = SCENARIOS[index % len(SCENARIOS)][0]
    body = {'question': question, 'catalog': CATALOG, 'today': '2026-12-18'}
    start = perf_counter()
    nlu = client.post('/v1/understand', json=body).raise_for_status().json()
    answer = client.post('/v1/respond', json={**body, **nlu}).raise_for_status().json()
    assert answer['answer']
    return (perf_counter() - start) * 1000


if __name__ == '__main__':
    with httpx.Client(base_url='http://127.0.0.1:8192', timeout=15, trust_env=False,
                      headers={'X-AI-Key': os.environ.get('AI_INTERNAL_KEY', '')}) as client:
        measure(client, 0)
        with ThreadPoolExecutor(max_workers=5) as pool:
            timings = sorted(pool.map(lambda i: measure(client, i), range(100)))
        print(f'Python only • n={len(timings)} • concurrency=5 • p50={median(timings):.1f} ms • '
              f'p95={timings[ceil(0.95 * len(timings)) - 1]:.1f} ms')
