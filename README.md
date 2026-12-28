![DeadLoop — a train circles the city on an elevated track](night-line.webp)

**Where does a closed bug report send the next person?** DeadLoop follows GitHub duplicate links until it finds an answer, a dead end or a loop. You can preview a closure before you make it. DeadLoop never edits issues.

[Open the source ZIP](https://github.com/aly1999-arch/DeadLoop/archive/refs/heads/main.zip) · [Real example](known-loop.json) · [Contribute](CONTRIBUTING.md) · [MIT](LICENSE)

## Try it in one minute

1. Download and extract the ZIP. Open **index.html** in a current Chrome, Edge or Firefox browser. Keep the files together.
2. The first view is a fictional project. Select **Circular closure**, then **Trace #623** to see how an extra report feeds the loop.
3. Expand **Try a closure**. Preview closing #202 in favor of #206. Both reports would lead into a cycle. No GitHub requests are needed.
4. Use **Open snapshot** to load **known-loop.json**. Or choose **Fill known example**, then **Scan GitHub** to request current public data. Check each linked comment.
5. Save HTML to share a static report, JSON to investigate later, Markdown for a discussion, or SVG for a sample badge. Check issue titles before sharing private results.

If local browser policy prevents API access, run the CLI below and open its snapshot. No token belongs in the browser.

## A real closure loop

| Report | Closure comment | Destination |
| --- | --- | --- |
| anthropics/claude-code #4182 | [August 19, 2025](https://github.com/anthropics/claude-code/issues/4182#issuecomment-3199920621) | #5528 |
| anthropics/claude-code #5528 | [August 15, 2025](https://github.com/anthropics/claude-code/issues/5528#issuecomment-3192319999) | #4182 |

The included snapshot captures the two public reports and their bot comments. This is a historical example of inconsistent routing. It says nothing about whether the underlying feature has since shipped. Live results can change.

## Command line

Install [Node.js 22+](https://nodejs.org/). Run from this directory. No npm install.

```sh
npm test
npm run demo
node cli.mjs --input known-loop.json --out reports
node cli.mjs anthropics/claude-code --issues 4182,5528 --out reports
node cli.mjs https://github.com/anthropics/claude-code/issues/4182
node cli.mjs owner/repo --pages 4 --budget 120 --out reports
node cli.mjs --demo --propose 202:206 --fail-on cycle
```

The final command intentionally exits 1. To try your own proposal, scan both numbers together with `--issues 12,24 --propose 12:24`. The reported count is the number of records whose outcome or endpoint changes **inside the sample**. It cannot include inbound issues outside the sample.

| Option | Behavior |
| --- | --- |
| --pages | Recent closed pages, default 2, max 50. Each page contains up to 100 items including skipped pull requests. |
| --issues | Comma-separated starting numbers, max 100. Follows destinations instead of listing pages. |
| --budget | API request ceiling, default 40 for CLI and 35 for browser. CLI max 2,000. |
| --strict | Live CLI only. Require a token and skip comment inference. Unconfirmed destinations stay unknown. |
| --out | Create a directory or replace its snapshot.json, report.html, report.md and badge.svg. |
| --fail-on | none (default), cycle, or review (cycles, not planned, unresolved or external). |
| npm run build | Generate reports/DeadLoop.html, a single-file dashboard you can copy. |

Exit 0 means the requested sample finished within the chosen gate. Exit 1 means a finding matched the gate. Exit 2 means incomplete coverage, invalid input or a request failure. Incomplete scans may still write useful partial reports.

![A train crosses the valley at sunset](viaduct.webp)

## Evidence and limits

- Candidate discovery uses [GitHub issues](https://docs.github.com/en/rest/issues/issues) closed with reason duplicate or the exact duplicate label. Open and reopened issues are endpoints. A label alone never creates a directed link. Other languages, custom labels and comments on unlabeled completed issues can be missed.
- With a token, the CLI first asks for [Issue.duplicateOf](https://docs.github.com/en/graphql/reference/issues#issue). Supply **GH_TOKEN** or **GITHUB_TOKEN** through your environment or secret manager, with only repository and issue read access. No credentials are saved by the tool. Access to private issues depends on the token and organization policies.
- Otherwise DeadLoop reads [timelines](https://docs.github.com/en/rest/issues/timeline). It accepts explicit first-line destinations from GitHub Actions or accounts GitHub identifies as owner, collaborator or member. Suggestions, quotes and ordinary commenters do not qualify. Reopening or unmarking clears earlier evidence. Conflicting destinations or missing links are unknown. A bot comment is an inference and can be wrong. Verify before acting.
- GitHub can omit the destination in REST. Strict mode may miss historically bot-closed loops. A timeline over 1,000 entries is marked incomplete. Cross-repository links stop at the boundary. Pull requests are outside the scope.
- **Not planned** may be intentional. **Completed** is a recorded decision. Neither status proves a bug was fixed. An open issue can still be locked. Each duplicate counts once per group. Thumbs up sum reactions on duplicate reports, never unique people.
- Scans are sampled, not a repository-wide verdict. GitHub limits anonymous use, normally [60 requests per hour per IP](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). Try a targeted scan first. For a 403 or 429 wait for the limit to reset. For 404 check spelling and access. Use the current owner/name after a repository move.
- Network traffic goes to api.github.com. No server stores the scan. Opening evidence links navigates to GitHub. Imported JSON is data, not a trusted attestation. Redact reports before posting.

## GitHub Actions

Copy this to `.github/workflows/deadloop.yml` in a checkout containing the action. In a different repository replace `uses: ./` with a pinned full commit of this repo once that repository has access to the action. Use a trusted runner and checkout. The action writes the summary and files in the runner's temporary deadloop directory. It never comments, closes or reopens anything.

```yaml
name: Audit duplicate routes
on: workflow_dispatch
permissions:
  contents: read
  issues: read
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - uses: ./
        with:
          fail-on: none
          budget: 80
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: deadloop
          path: ${{ runner.temp }}/deadloop
          retention-days: 5
```

Start with reporting only. A cycle based on an inferred comment needs human review before enforcement. Artifact access may expose private issue titles to readers of your workflow.

## How the graph works

Each candidate has zero or one usable destination. The analyzer follows paths iteratively, remembers each node's position on the current path and reuses resolved results. A repeated node identifies the exact loop. Incoming tails share its group. The graph walk is linear in the number of records and links before sorting. Graphs with conflicting evidence stop instead of guessing.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the snapshot format, tests and known test boundaries.
