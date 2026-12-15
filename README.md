# MaRDI Portal Status

**Live page: https://status.portal.mardi4nfdi.de/**

Static status page for the MaRDI portal, served with GitHub Pages.
The address above redirects to https://mardi4nfdi.github.io/portal-status/, which also
works when the cluster is down.
Adapted from the EPISERVE status page.

## What the page shows

- Overall banner: "All systems operational", "Partial outage" (a service is not
  OK), "Critical alerts active" (services are OK but critical alerts are firing)
  or, when the data is older than 45 minutes, "Status data is outdated". If the
  data cannot be loaded: "Status data unavailable".
- Number of active warning and critical alerts of the whole cluster, including
  staging (counts only).
- Public services, each with a 30-day bar, one square per day:

| Service | Up when |
|---|---|
| Wikibase | the MediaWiki API returns the site statistics (not cached by Varnish) |
| Search | the entity search (`wbsearchentities`) returns a result |
| WDQS | the SPARQL endpoint answers `ASK { ?s ?p ?o }` with true |
| QLever | the SPARQL endpoint answers `ASK { ?s ?p ?o }` with true |
| DOIP server | `/doip/hello` reports ok and TCP port 3567 answers a DOIP hello (certificate not verified) |
| FDO server | `/fdo/Q1` returns the record |

Each check has a timeout of 12 seconds and is repeated once.

- Workflow Server (Prefect, production work pool only); does not change the banner:
  - "All components": server, worker, database and scheduler. The scheduler is up when
    every scheduled flow has a planned run.
  - "All flows": up when the last run of every scheduled flow completed, the next one is
    planned and none is overdue by more than an hour. Counts only, no flow names.
  - "unknown" (grey) when the state cannot be determined; such checks are not counted.
- Open connections: open HTTPS connections to all portal services (Traefik, including
  crawlers), sampled every 15 minutes, last 48 hours, read from Prometheus. The dashed line is the average of the last 7 days (`connections_avg_7d`); it is left
  out when the field is missing. The card shows "No data"
  when Prometheus cannot be read.
- Request latency: p50, p95 and p99 of the duration of all HTTPS requests (Traefik, including
  crawlers and errors), the same metric as in the Grafana dashboard "MaRDI Traefik Overview",
  but averaged over 15 instead of 2 minutes. The largest finite histogram bucket is 10 s, so
  slower requests show as 10 s. Last 48 hours; "No data" when Prometheus cannot be read.

## Data

The page reads `status.json` from the `data` branch. A CronJob in the cluster
(`portal-k8s`, `apps/production/status-page`) replaces that file every 15 minutes with
a force push, so the `data` branch always has a single commit.

If the CronJob cannot read the previous file (including "not found"), it publishes
nothing, so that the history is not overwritten. If the `data` branch is lost,
recreate it with a `status.json` that contains `{"schema": 1, "history": {}}`.

## Development

No build step, no dependencies.

```
node --test            # run the tests in tests/
python3 -m http.server # then open http://localhost:8000/?src=sample.json
```

`?src=` accepts only a relative path. `sample.json` is a local copy of a status
file and is not committed.
