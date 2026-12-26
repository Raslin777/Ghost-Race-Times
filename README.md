# Ghost Race times

0-60 mph, 1/8 mile and 1/4 mile runs for Ghost Race, an app in the making for BMW iDrive 7 head units. You race another driver's saved run instead of another car.

**For a drag strip or a closed course only.** Never on a public road.

## How a run gets here

The app sends a run to a small relay. The relay checks it, works out the times from the speed readings and opens an issue here. You need no GitHub account to race.

An entry shows the name the driver picked, the car, the times, the speed readings and a driver id that stays the same for one car. It holds no location and no VIN, and the relay refuses a run that has either.

You pick a name on the first start. A name belongs to one driver, so nobody else can take it.

**[The leaderboard](LEADERBOARD.md)** has a list for stock and one for tuned cars: 0-60 mph, 1/8 mile, 1/4 mile and 60-130 mph. A job makes it again whenever an entry comes or goes. The app reads the same lists from `board.json`.

## Stock cars

`stock.json` holds 0-60, 1/8 mile, 1/4 mile and 60-130 times for 8,452 stock versions of cars sold in the US since model year 2000, so there is always somebody to race.

**Nearly all of these times are estimates, not tests.** They are worked out from the power, the weight and the drag that the maker reported to the US Environmental Protection Agency (public [test car lists](https://www.epa.gov/compliance-and-fuel-economy-data/data-cars-used-testing-fuel-economy)), with a model set by 108 published road tests. 85 versions have a published test of their own and are set to run what they ran there; they are marked as tested.

How far off an estimate is, measured on tested cars the model had not seen:

| | Typical | 9 out of 10 within |
|---|---|---|
| 1/4 mile time | 2.3 % | 5.8 % |
| 1/4 mile speed | 1.8 % | 4.9 % |
| 0-60 mph | 7.3 % | 15 % |
| 60-130 mph | 6.7 % | 20 % |

- Times are for a good surface and leave out the first foot, as US magazines do.
- 60-130 is there only for cars that are likely to reach 130 mph. Speed limiters are not in the data, so some of these cars may stop short of it.
- Missing: cars before 2000, cars sold only in Canada or Mexico, heavy pickups, and some versions the EPA lists only under a sister model or without a usable power figure.
- A number is wrong? Open an issue with the car and where the right one can be found.

## Good to know

- The car reports its speed about 10 times a second, so the hundredths are an estimate. Very close runs count as a tie.
- Impossible runs are refused. A made-up run that looks possible can still get through.
- To have a run removed, open an issue with its number.
