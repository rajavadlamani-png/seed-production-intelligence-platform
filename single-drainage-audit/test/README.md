# Test fixtures

- wh-syn-026-report-regression.json is transcribed from the report reference recorded in the fixture. It preserves the report's date-only 00:00Z acquisition labels and explicitly notes that actual sensing timestamps and product names were not retained.
- The legacy paired-band labels are used only to reproduce the historical defect. They are not the new calibrated observation model.
- Tests assert that a wet-to-unclassified transition is not a drainage candidate, that the WH-SYN-026 fixture contains no dry-compatible legacy observations, and that end-of-season optical decline remains a confounder requiring cautious interpretation.
- Synthetic revisit tests calculate observation opportunity under a uniformly random event-start phase. They do not estimate real-world detection accuracy or event probability.

Run: node --test single-drainage-audit/test/*.test.mjs
