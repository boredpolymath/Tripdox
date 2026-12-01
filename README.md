# Tripdox

Tripdox keeps the details you might need when a trip goes sideways in one offline workspace. Compare the coverage you’ve recorded, save assistance contacts, and keep receipts, expenses, and claim documents together by trip.

## Open Tripdox

[Download Tripdox.html](https://raw.githubusercontent.com/boredpolymath/Tripdox/main/Tripdox.html) and open the saved file in Chrome. No account or local server is required. Choose **New trip** to start your own briefing or **Open the Lisbon example** to explore with fictional data.

| Stage | What you can do |
| --- | --- |
| Before you travel | Compare recorded policy terms, flag questions on a checklist, estimate costs, and make a backup plan. |
| During a disruption | Find your saved assistance contacts, consult offline guides, and log what happened with expenses and receipts. |
| After a disruption | Track claim status and reimbursement, check off document requirements, and export a claim ZIP with selected evidence. |

Confirm coverage and claim requirements with your providers. Tripdox organizes the information you enter.

## Your data and backups

Trips and attachments are stored in your browser profile. Use **Settings → Export backup** before changing the file’s location, switching browsers, or clearing browser data. Use **Import backup** to restore your workspace. Backups and claim ZIPs can contain personal information, so keep them somewhere private.

If you used the earlier **TravelShield.html** build, export a backup there and import it into Tripdox. Tripdox supports version 1 and version 2 workspace backups.

## Build from source

Run `python3 build.py` from the repository root to regenerate the standalone `Tripdox.html` from `src/`. The build uses Python’s standard library.

See [Contributing](CONTRIBUTING.md) for how to report an issue or propose a change. Tripdox is available under the [MIT License](LICENSE).
