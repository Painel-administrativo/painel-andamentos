"""Capture official DJERJ PDFs for assisted review; never approve a rule."""
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.request
from zoneinfo import ZoneInfo

base = 'https://painel-andamentos-backend.vercel.app'
token = os.environ.get('AUTH_AUTOMATION_TOKEN', '')
if not token:
    sys.exit('Configure AUTH_AUTOMATION_TOKEN nos secrets do repositório.')
today = datetime.datetime.now(ZoneInfo('America/Sao_Paulo')).date()
# The court's site answers HTTP 429 to bursts. Space the dates out and, when the
# backend reports throttling, wait (honouring Retry-After) and try again.
PAUSA_ENTRE_DATAS = 20
ESPERAS_429 = (60, 120, 180)
pedidas = [d.strip() for d in os.environ.get('DATAS', '').split(',') if d.strip()]
if pedidas:
    # Manual backfill of specific dates (YYYY-MM-DD) from workflow_dispatch.
    days = [datetime.date.fromisoformat(d) for d in pedidas]
else:
    # Overlapping window catches revised editions and retries source failures.
    days = [today - datetime.timedelta(days=back) for back in range(5)]
    days = [d for d in days if d.weekday() < 5]


def espera_429(error, tentativa):
    try:
        pedido = int(error.headers.get('Retry-After', ''))
    except ValueError:
        pedido = 0
    return min(max(pedido, ESPERAS_429[tentativa]), 300)


failures = 0
for index, day in enumerate(days):
    if index:
        time.sleep(PAUSA_ENTRE_DATAS)
    req = urllib.request.Request(base + '/api/calendario/coletar', method='POST',
        headers={'Content-Type': 'application/json', 'x-automation-token': token},
        data=json.dumps({'data': day.isoformat()}).encode())
    try:
        # On deploy-triggered runs the previous version may still reject this new route.
        # Capture is idempotent; retry only explicit temporary deployment responses.
        attempt = throttled = 0
        while True:
            try:
                with urllib.request.urlopen(req, timeout=60) as response:
                    result = json.load(response)
                break
            except urllib.error.HTTPError as error:
                if error.code == 429 and throttled < len(ESPERAS_429):
                    wait = espera_429(error, throttled)
                    throttled += 1
                    print(f'{day}: fonte limitou as consultas (HTTP 429); nova tentativa em {wait}s.')
                    time.sleep(wait)
                    continue
                if error.code not in (401, 404, 503) or attempt == 4:
                    raise
                attempt += 1
                time.sleep(20)
        if not isinstance(result.get('id'), str):
            raise ValueError('Resposta inválida')
        print(f'{day}: documento arquivado; repetido={result.get("repetido")}; candidatos={result.get("propostas")}')
    except urllib.error.HTTPError as error:
        failures += 1
        # Print only a bounded HTTP status; response bodies may carry private data.
        print(f'{day}: captura não confirmada (HTTP {error.code}). Confira o histórico do calendário para a causa. Não equivale a ausência de edição.')
    except Exception:
        # Do not log server payloads, HTTP headers or secrets.
        failures += 1
        print(f'{day}: captura não confirmada. Confira o histórico do calendário; pode não haver edição nesta data.')
if failures:
    sys.exit(f'{failures} captura(s) não confirmada(s). Não certificar o calendário como atualizado.')
