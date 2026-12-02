# Part B review: fills, P&L and charges

The supplied code groups fills by option symbol, tracks a signed quantity and average price, marks remaining positions against LTP, then subtracts brokerage and STT. That is the right broad shape, but several details make its P&L unsafe for a trader.

Line numbers below refer to the supplied Part B snippet, starting at `type Fill = {` as line 1.

| Severity | Line(s)      | Problem and trader impact                                                                                                                                                                                                                                               |
| -------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical | 29           | Realised P&L has the same sign formula for both directions. Closing a short by buying higher should lose `(average − buy price) × quantity`; the code reports a gain. A losing short-cover can appear profitable.                                                       |
| Critical | 24           | The average price for an added position is `(old average + new price) / 2`. It ignores the old quantity and the new fill quantity. Adding one lot to ten lots is treated like adding ten to ten, so realised and unrealised P&L can both be materially wrong.           |
| Critical | 30           | A fill larger than the existing position can close it and open a position in the opposite direction, but the residual opening quantity keeps the old position’s average price. The new short/long is marked from the wrong entry price.                                 |
| High     | 24           | After a position is fully closed, a later new fill enters the `pos.qty === 0` branch but averages the stale old `avgPrice` with the new price. A fresh position begins with a false cost basis.                                                                         |
| High     | 47           | Premium turnover is `price × lots`, although `price` is per unit and quantity elsewhere is `lots × LOT_SIZE`. STT is understated by the lot size (75 here), making net P&L look too high.                                                                               |
| High     | 19 and 46–49 | There is no validation that lots are positive integers or that prices are finite and non-negative. A bad broker payload can create negative turnover, nonsensical charges, or NaN P&L.                                                                                  |
| Medium   | 36 and 44    | Missing `ltp[p.symbol]` is used in arithmetic without a check. The result becomes `NaN`, then `Math.round(NaN)` is returned. The trader gets an invalid daily total instead of a clear missing-price error.                                                             |
| Medium   | 18–33        | Fills are processed in caller order even though each fill has a timestamp. If broker data arrives unsorted, FIFO-style realised P&L and the average cost can differ from the actual execution sequence. Sort by `time` or state a documented broker ordering guarantee. |
| Medium   | 18           | Fill IDs are supplied but never deduplicated. A replayed broker event is counted twice in quantity, realised P&L and charges, which can double a trade’s apparent effect.                                                                                               |
| Low      | 53–56        | The function rounds realised, unrealised, charges and total separately to whole rupees. This hides paise and can make displayed components not add up cleanly. Keep exact amounts for calculation; apply a documented display/settlement rounding rule at the boundary. |

## Most dangerous issue

The line 29 direction error is the most dangerous because it can reverse realised P&L for a short position. A trader buying back a short option after a premium rise sees a gain rather than a loss. This is not a small rounding difference; it can invert the decision signal.

```ts
it('records a loss when a short option is bought back at a higher premium', () => {
  const fills = [
    {
      id: '1',
      symbol: 'NIFTY 29DEC 24000 CE',
      side: 'SELL',
      lots: 1,
      price: 100,
      time: '2026-12-01T09:20:15+05:30',
    },
    {
      id: '2',
      symbol: 'NIFTY 29DEC 24000 CE',
      side: 'BUY',
      lots: 1,
      price: 120,
      time: '2026-12-01T09:21:15+05:30',
    },
  ] as const;

  const position = buildPositions(fills).get(fills[0].symbol)!;
  // (sell 100 - buy 120) × 75 units
  expect(position.realised).toBe(-1500);
});
```

The submitted code returns `+1500` for this case. A corrected implementation needs a direction-aware closing formula, for example `sign(oldQty) * (fillPrice - averagePrice) * closingQty` when the sign convention is positive for long quantity.

## AI use for this review

I used AI as a checklist for position, cost-basis and charge edge cases, then checked each finding against the supplied code and a small worked short-cover example. It did not replace the review: the severity ranking and the regression test came from tracing the signed quantities and per-unit/lot-size units myself.
