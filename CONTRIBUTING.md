# Contributing to Tripdox

Report bugs through [GitHub Issues](https://github.com/boredpolymath/Tripdox/issues/new/choose). Include your browser and operating system, the steps to reproduce the issue, and what you expected. Use the Lisbon example or fictional trip details. Keep real policies, claims, receipts, and backups out of public reports.

For a pull request, change the files in `src/`, run `python3 build.py`, and include the regenerated `Tripdox.html`. Open the built file directly in Chrome and exercise the affected workflow. For layout changes, check both narrow and wide windows. Describe the behavior you changed and how you verified it.

For comparison changes, check **All**, **Potential gaps**, and **Overlaps** with the Lisbon example at a narrow and wide width. For navigation changes, confirm that **Home** returns directly to the trip list and **Back** returns to the previous screen.

Run `node --test tests/*.test.cjs` with Node 22 or newer to check backup compatibility and ZIP integrity. GitHub also rebuilds the standalone file and checks that it matches the committed artifact.
