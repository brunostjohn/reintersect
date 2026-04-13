#!/bin/sh
# Apply latency toxics to the toxiproxy proxies defined in config.json.
# Toxics are applied to BOTH streams so the simulated latency is symmetric
# (upstream = client -> server, downstream = server -> client).
# Idempotent: DELETE any existing toxic with the same name before POSTing.

set -eu

TOXI="${TOXIPROXY_URL:-http://toxiproxy:8474}"

echo "waiting for toxiproxy at ${TOXI}..."
until curl -sf "${TOXI}/version" >/dev/null 2>&1; do
  sleep 0.5
done
echo "toxiproxy is up"

apply_toxic() {
  proxy="$1"
  name="$2"
  payload="$3"

  curl -sS -o /dev/null -X DELETE "${TOXI}/proxies/${proxy}/toxics/${name}" || true
  curl -fsS -o /dev/null -X POST "${TOXI}/proxies/${proxy}/toxics" \
    -H "Content-Type: application/json" \
    -d "${payload}"

  echo "applied toxic ${name} to ${proxy}"
}

# Postgres: 20-30ms (25ms +/- 5ms jitter) each direction.
apply_toxic postgres latency_downstream \
  '{"name":"latency_downstream","type":"latency","stream":"downstream","attributes":{"latency":25,"jitter":5}}'
apply_toxic postgres latency_upstream \
  '{"name":"latency_upstream","type":"latency","stream":"upstream","attributes":{"latency":25,"jitter":5}}'

# Redis: flat 8ms each direction.
apply_toxic redis latency_downstream \
  '{"name":"latency_downstream","type":"latency","stream":"downstream","attributes":{"latency":8,"jitter":0}}'
apply_toxic redis latency_upstream \
  '{"name":"latency_upstream","type":"latency","stream":"upstream","attributes":{"latency":8,"jitter":0}}'

# Meilisearch: flat 10ms each direction.
apply_toxic meilisearch latency_downstream \
  '{"name":"latency_downstream","type":"latency","stream":"downstream","attributes":{"latency":10,"jitter":0}}'
apply_toxic meilisearch latency_upstream \
  '{"name":"latency_upstream","type":"latency","stream":"upstream","attributes":{"latency":10,"jitter":0}}'

echo "all toxics applied"
