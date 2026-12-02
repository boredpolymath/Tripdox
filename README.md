# Tripdox

Tripdox keeps the details you might need when a trip goes sideways in one offline workspace. Compare the coverage you’ve recorded, save assistance contacts, and keep receipts, expenses, and claim documents together by trip.

[MIT License](LICENSE) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security policy](SECURITY.md)

## Open Tripdox

Open the [Tripdox web app](https://boredpolymath.github.io/Tripdox/app/). In Chrome, choose **Install** when offered. In Safari on iPhone or iPad, use **Share → Add to Home Screen**. Open the web app online once so it can prepare for offline use.

The [Tripdox homepage](https://boredpolymath.github.io/Tripdox/) also offers a standalone HTML download that opens directly in Chrome. Choose **New trip** or explore the fictional Lisbon example in either version.

| Stage | What you can do |
| --- | --- |
| Before you travel | Compare recorded policy terms, flag questions on a checklist, estimate costs, and make a backup plan. |
| During a disruption | Find your saved assistance contacts, consult offline guides, and log what happened with expenses and receipts. |
| After a disruption | Track claim status and reimbursement, check off document requirements, and export a claim ZIP with selected evidence. |

Confirm coverage and claim requirements with your providers. Tripdox organizes the information you enter.

## Find your way around

Open a trip briefing to reach its policies, coverage checklist, planner, and disruption tools. **Home** returns to the trip list from any screen that shows it. **Back** returns to the previous screen.

**Policy comparison** lists all coverage categories by default. Use **Potential gaps** or **Overlaps** to narrow the list. The filter counts show how many categories match, a dash means coverage is unknown, and limits are shown per policy. On a phone, tap a category to see its policy details.

## Your data and backups

Trips and attachments are stored in your browser profile. Use **Settings → Export backup** before changing the file’s location, switching browsers, or clearing browser data. Use **Import backup** to restore your workspace. Backups and claim ZIPs can contain personal information, so keep them somewhere private.

**Export backup** saves a JSON file for a workspace without attachments and a ZIP file when it includes receipts or other evidence. **Import backup** accepts both formats, including older version 1 and version 2 JSON backups.

To move trips between the standalone file and the web app, export a backup from the original workspace and import it into the other one. The same steps work for the earlier **TravelShield.html** build.

## Build from source

Run `python3 build.py` from the repository root to regenerate the standalone `Tripdox.html` from `src/`. The build uses Python’s standard library.

Run `python3 build_pages.py` after rebuilding to stage the download page and installable app in `_site/`.
