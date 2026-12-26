# Speed, 2026-12-26

Measured on a development computer with other programs running and about 1 GB of memory free. **These are not the speeds on GoDaddy**, which have not been measured.

## Pages in Chromium

| Page | First byte | Largest content (LCP) | Layout shift (CLS) | Requests | Sent |
|---|---|---|---|---|---|
| Customer campaign page | 28 ms | 0.5 s | 0 | 19 | 366 KB |
| Admin sign-in | 6 ms | 0.1 s | 0 | 17 | 49 KB* |
| Home | 9 ms | 0.1 s | 0 | 59 | 106 KB* |
| Stock | 13 ms | 0.3 s | 0.003 | 53 | 49 KB* |
| Report "Customers and gifts" | 16 ms | 0.2 s | 0.043 | 51 | 44 KB* |

\* Part of the files came from the browser's cache of the page before.

Good is an LCP under 2.5 s and a CLS under 0.1. The time to react to a tap (INP) was not measured: it needs real visitors.

## Staff pages with 30,000 past customers at 50 dealers

| Page | Typical | Slowest of 7 |
|---|---|---|
| Most lists and reports, all dealers | 0.04 to 0.3 s | 0.4 s |
| Home, all dealers | 0.5 s | 0.9 s |
| Report "Campaigns and dealers", all dealers | 0.8 s | 2.2 s |
| Every page, one dealer | About 0.05 s | 0.09 s |
| Download of 19,572 customers | 3.8 s | 3.8 s |

## 100 customers in one second at one dealer with 96 gifts

96 won, 4 were told there is no stock, and stock and history agreed. In two runs the slowest request took 6.8 s and 5.9 s; the typical step took 2 to 5 s. On 2026-12-25, on a less busy computer, the slowest was 2.8 s.

## Advice

- Measure on the live site with a real phone at a dealer. The first visit matters most: 366 KB.
- "Campaigns and dealers" for all dealers is the slowest report. It is good enough for now; look again if a campaign passes 30,000 customers.
