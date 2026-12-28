# Contributing to DeadLoop

Use Node 22 or later. Run `npm test`, `npm run demo` and `npm run build`. Open index.html and check both the example and the known loop. Test narrow screens, keyboard access and report downloads when editing the dashboard.

## Snapshot v1

```json
{
  "version": 1,
  "repo": "example/repo",
  "mode": "sample",
  "coverage": {"inspected": 2, "partial": false},
  "nodes": [
    {"id": 7, "state": "duplicate", "source": "github", "to": 8},
    {"id": 8, "state": "open"}
  ]
}
```

IDs are local issue numbers. Sources are github, comment, bot, proposal and none. State is open, completed, not_planned, closed, duplicate, missing or pr. Only a duplicate with a known source may have a target. Use remote for an external owner/repository. The optional comment field is a numeric GitHub comment ID. Up to 10,000 records per snapshot.

## Changes that help

- Add real closure phrasing with a synthetic fixture and a near miss that must stay unknown.
- Test conflicting closures and old links after reopening.
- Preserve the read-only API boundary and the distinction between inferred and authoritative evidence.
- Include only public issue URLs or invented examples. Remove tokens, private project names and unrelated conversation text.

The tests run offline with mocked API responses, a reduced replay based on the two public issue timelines, a browser control test with a DOM double, CLI checks, a long chain and randomized comparisons. Run the live commands separately to verify current provider behavior. A hosted Actions run and browser rendering require separate checks.
