# Initial regression results

**Status:** local deterministic test fixture; not an independently validated sensor classifier.

## WH-SYN-026 source

Baseline report: `SH-dMRV-20261129-WH-SYN-026-6CA9E8`, generated 29 November 2026. The report contains 15 Sentinel-1 field-median observations from 11 June to 21 November 2026 and six Sentinel-2 P5D interval observations. The PDF explicitly states that no persistent dry-like reference-band interval was identified, while the legacy rule flagged three wet/saturated exits.

The regression fixture copies the 15 VV/VH medians from the report and re-applies the legacy paired bands solely to reproduce the known defect.

## Signature 1 — 12 July to 24 July 2026

- VV: -9.3688 dB to -12.8852 dB; delta -3.5164 dB.
- VH: -17.1156 dB to -24.6920 dB; delta -7.5764 dB.
- The 24 July observation does not match the paired dry-like reference band.
- The transition is labelled unclassified, not a drainage candidate.
- Both channels decrease; a flooding-direction change or possible noise-floor effect is recorded as an alternative explanation, not a confirmed physical cause.

## Signature 2 — 10 September to 22 September 2026

- 10 September uniquely matches the legacy wet band.
- 22 September is vegetation-influenced under the legacy paired ranges, not dry-like.
- The report states no Sentinel-2 interval overlaps this radar transition window.
- The transition is not a drainage candidate.

## Signature 3 — 28 October to 9 November 2026

- 28 October matches the legacy wet band; 9 November does not match a unique dry-like band.
- Sentinel-2 NDVI and NDMI decline materially in the late-season intervals. The report gives NDVI mean 0.5308 for 25–30 October and 0.3443 for 9–14 November; NDMI mean 0.1652 and 0.0146 respectively.
- This is a phenology/senescence alternative explanation. Because no planting/harvest annotations or crop calendar were recorded, the sequence is labelled `end_of_season_ambiguous`, with crop stage unknown. It is not a mid-season drainage candidate.

## Overall regression expectation

- No observation in the 15-record fixture matches the legacy paired dry-like band.
- Overall finding: `Not supported`.
- Candidate drainage sequences: zero.
- Signature 1: unclassified transition with possible flooding-direction/noise-floor alternative.
- Signature 3: end-of-season ambiguous.
- The test demonstrates correction of the known wet-band-exit defect; it does not validate the underlying VV/VH thresholds.

## WH-SYN-010

The exact PDF/report reference `SH-dMRV-20261128-WH-SYN-010-FE2598` was not found in the accessible Library search. The event dates 21–28 June 2026 are known from the project discussion, but its raw VV/VH observations and optical data are not present in the currently inspected source material. No numerical reclassification is claimed until the exact report or source observations are available.
