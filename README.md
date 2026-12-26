# Ghost Race times

0-60 mph, 1/8 mile and 1/4 mile runs for Ghost Race, an app in the making for BMW iDrive 7 head units. You race another driver's saved run instead of another car.

**For a drag strip or a closed course only.** Never on a public road.

## How a run gets here

The app sends a run to a small relay. The relay checks it, works out the times from the speed readings and opens an issue here. You need no GitHub account to race.

An entry shows the name the driver picked, the car, the times, the speed readings and a driver id that stays the same for one car. It holds no location and no VIN, and the relay refuses a run that has either.

## Good to know

- The car reports its speed about 10 times a second, so the hundredths are an estimate. Very close runs count as a tie.
- Impossible runs are refused. A made-up run that looks possible can still get through.
- To have a run removed, open an issue with its number.
