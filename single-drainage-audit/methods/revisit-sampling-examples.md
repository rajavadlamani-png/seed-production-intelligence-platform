# Revisit-dependent sampling opportunity examples

These are idealized steady-state, random-event-start-phase calculations for regular acquisition spacing. They are not model accuracy, event probabilities, or proof of a continuous surface condition. Actual runs use the actual acquisition timestamps and report their gaps.

For regular revisit interval R and event duration D:

- Opportunity for at least one acquisition: approximately min(D / R, 1).
- Opportunity for at least two acquisitions: approximately min(max(D − R, 0) / R, 1).

| Dry-spell duration | Revisit | At least one acquisition | At least two acquisitions |
|---:|---:|---:|---:|
| 7 days | 6 days | 100% | approximately 16.7% |
| 10 days | 6 days | 100% | approximately 66.7% |
| 14 days | 6 days | 100% | 100% |
| 7 days | 12 days | approximately 58.3% | 0% |
| 10 days | 12 days | approximately 83.3% | 0% |
| 14 days | 12 days | 100% | approximately 16.7% |

## Interpretation

1. A 12-day revisit can miss a 7-day event entirely; the one-acquisition opportunity is approximately 7/12 under the stated assumption.
2. Even if one acquisition intersects an event, that observation cannot establish duration.
3. Two acquisitions during an event still do not prove that the surface condition remained continuous between them.
4. The sequence engine therefore reports the observed first-to-last dry-compatible acquisition span as a lower bound, and the preceding-wet to following-wet interval as a maximum possible bound.
5. If the minimum observed span is below 7 days, the sequence cannot be classified as meeting the 7-day lower bound. If the maximum possible bound exceeds 14 days, the sequence cannot be bounded within the proposed 7–14-day window.
6. For irregular revisit schedules, use the gap-weighted estimates in the application and show every actual interval. Do not substitute a nominal revisit assumption for actual acquisitions.
