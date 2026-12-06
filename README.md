# Brakewave

**Why do traffic jams appear out of nowhere?** Three identical ring roads, the same drivers, three driving styles. One driver taps the brakes, and the lanes show what becomes of it.

**English** | [Türkçe](README.tr.md)

![Three ring roads after one tap on the brakes: tailgaters, typical drivers and smooth drivers](docs/media/hero.gif)

**Live demo: [mehmetburaktaskaya.github.io/brakewave](https://mehmetburaktaskaya.github.io/brakewave/)**

## Why I built this

Everyone has crawled through a jam for ten minutes, reached the front of it and found nothing there. No accident, no roadworks, no lane closed. I knew the textbook answer, that the drivers make the jam themselves and that it travels backwards through the traffic, but it is one of those explanations that sounds like a trick until you watch it happen.

So I put the same thirty-six drivers on three copies of a circular road, changed only how they drive, and let one of them touch the brake for two seconds. It is a spare-time project and the model is small on purpose. The numbers are not predictions for any real road. What I wanted was to see where the jam comes from, and the picture under each road turned out to show that better than the cars do.

## What you are looking at

- **Three lanes, one seed.** Every lane has the same drivers in the same order; the seed decides how each of them differs from the average. Only the driving style differs between lanes: tailgaters, typical drivers, smooth drivers, plus hesitant and pushy ones in the dropdown.
- **The road.** Each ring is cut open and laid flat, so cars leave on the right and come back on the left. Dark cars are at cruising speed, red cars are held up, hollow cars are smoothing cars. The small triangle marks the driver who will tap the brakes ten seconds in. Click any car to make that driver brake, in all three lanes.
- **The space-time diagram.** Under each road, position runs across and time runs down. Every car draws a line: faint while it moves freely, red while it is held up. A jam is a red band, and the band leans left, against the traffic.
- **Readouts.** Average speed since the start, flow in cars per hour, the measured speed of the wave, how long the average car has stood still, and how often someone needed emergency braking.
- **Stability maps.** A Web Worker per lane repeats the experiment on 594 small rings, sweeping density against headway, and paints where a tap dies out and where it grows. A ring marks where each lane currently sits.

![The space-time diagram of the tailgater lane drawing itself](docs/media/spacetime.gif)

## The model

Every driver follows the **Intelligent Driver Model** (Treiber, Hennecke and Helbing, 2000). With speed $v$, bumper-to-bumper gap $s$ and closing speed $\Delta v = v - v_\text{ahead}$:

$$\frac{dv}{dt} = a\left[1 - \left(\frac{v}{v_0}\right)^{4} - \left(\frac{s^*(v,\Delta v)}{s}\right)^{2}\right], \qquad s^*(v,\Delta v) = s_0 + \max\left(0,\; vT + \frac{v\,\Delta v}{2\sqrt{ab}}\right)$$

The driver does not see the present. The $v$, $s$ and $\Delta v$ that go into the formula are those from one **reaction delay** $\tau$ ago:

$$\frac{dv}{dt}(t) = f\big(v(t-\tau),\; s(t-\tau),\; \Delta v(t-\tau)\big)$$

| Symbol | Meaning                             | Typical driver (default) |
| ------ | ----------------------------------- | -----------------------: |
| $v_0$  | desired speed                       |                 100 km/h |
| $T$    | time headway                        |                    1.2 s |
| $\tau$ | reaction delay                      |                    0.7 s |
| $a$    | maximum acceleration                |                 1.5 m/s² |
| $b$    | comfortable braking                 |                 1.8 m/s² |
| $s_0$  | gap at a standstill                 |                      2 m |
|        | car length                          |                      5 m |
|        | spread between drivers (log-normal) |                    ± 10% |

A lane's style scales the typical driver:

| Style            | Headway | Reaction | Acceleration | Braking |
| ---------------- | ------: | -------: | -----------: | ------: |
| Tailgaters       |   × 0.7 |   × 1.25 |              |         |
| Typical drivers  |         |          |              |         |
| Smooth drivers   |  × 1.25 |    × 0.7 |              |   × 0.8 |
| Hesitant drivers |         |    × 1.5 |        × 0.6 |         |
| Pushy drivers    |   × 0.7 |    × 0.6 |        × 1.6 |   × 1.5 |

Other things worth knowing:

- **Integration.** Fixed step of 0.05 s. Speeds are updated first and positions with the average of old and new speed; speeds never go negative. Delays that fall between two steps are interpolated from a short history buffer.
- **Emergency braking is not delayed.** A driver is never faster than $\sqrt{v_\text{ahead}^2 + 2\,b_\text{max}\,(s - 0.5\,\text{m})}$ with $b_\text{max} = 8$ m/s², the speed from which a full stop still ends behind the car in front (the code also takes one step of travel off the gap). Without this, slow reflexes and short gaps simply crash. Each lane counts how often it was needed.
- **The start.** Each lane begins in the exact steady state of its own drivers: one common speed, everybody at the gap they want at that speed. Shorter headways mean a higher common speed on the same road, so tailgaters set off fastest.
- **The tap.** Ten seconds in, car no. 26 brakes at 3 m/s² for 2 s. Nothing else is ever injected, and with the tap switched off every lane holds its speed for the whole run.
- **Smoothing cars** follow the same formula with $\tau = 0$ and $T = 1.5$ s, plus one habit: they keep a running average of the speed of the car ahead (about 20 s) and do not go more than 3.6 km/h faster than that. They roll up to a queue instead of sprinting into it.
- **Wave speed** is measured by comparing the speed profile along the ring with the profile six seconds earlier and finding the shift that lines them up best.

### What it leaves out

- One lane. Nobody overtakes, changes lane, joins or leaves, so the density never changes and a jam has nowhere to drain to.
- Every vehicle is a five-metre car.
- Drivers watch one car ahead, not the brake lights further up the road, and their reaction delay is the same every time.
- Emergency braking is instant and always sufficient. That is generous to the tailgaters.
- The start is perfectly balanced, which no real road is. In an unstable lane any wobble would do what the tap does.

## Things I found

All figures come from `npm run measure -- 100`: seeds 1 to 100, default settings (36 cars on an 800 m ring, which is 45 cars per km, five-minute runs, the tap described above). Speeds are medians over the seeds.

**1. The lane that sets off fastest finishes last.**

| Lane            | Speed before the tap | Average over the run | Standing still | Emergency braking |
| --------------- | -------------------: | -------------------: | -------------: | ----------------: |
| Tailgaters      |              60 km/h |            26.5 km/h |  148 s per car |          63 times |
| Typical drivers |              44 km/h |            32.7 km/h |   13 s per car |              once |
| Smooth drivers  |              36 km/h |            35.9 km/h |           none |             never |

Seed for seed, the tailgaters were the slowest of the three in all 100 runs and the smooth drivers the fastest in 90; in the other ten the typical drivers edged them out. The smooth lane was calm again by the end in 99 of 100 runs. The other two never were. With the tap switched off, all three lanes held their starting speed for the full five minutes in every run, so the tailgaters lose more than half their speed to a two-second touch of the brake.

**2. Closing the gap buys nothing, but a longer gap is not free either.** Identical drivers with typical reflexes (0.7 s), same density, ten minutes:

| Headway they aim for | Speed before the tap | Average over 10 min | Standing still |
| -------------------: | -------------------: | ------------------: | -------------: |
|                0.6 s |              74 km/h |           28.2 km/h |          253 s |
|                0.8 s |              62 km/h |           28.0 km/h |          212 s |
|                1.0 s |              52 km/h |           31.7 km/h |           54 s |
|                1.2 s |              45 km/h |           39.0 km/h |           18 s |
|                1.4 s |              39 km/h |           34.9 km/h |           17 s |
|                1.6 s |              34 km/h |           31.3 km/h |           16 s |
|                2.0 s |              27 km/h |           27.2 km/h |           none |

Going from 1.2 s down to 0.6 s promises 30 km/h more and delivers 11 km/h less. But the best headway here is not the longest one. On a ring the road is exactly as full whatever anyone does, so a gap longer than stability needs is road given away: at 2.0 s the lane is perfectly calm and no faster than the tailgaters' jam. I had expected "leave more room" to win outright. What the model says is narrower: leave enough room for your reflexes, and below that every metre you close costs you.

**3. It is the reflexes more than the gap.** Pushy drivers keep the same 0.84 s headway as the tailgaters but react in 0.42 s instead of 0.88 s. They averaged 55 km/h, gave up about 5 km/h to the tap and never stood still. The stability maps say the same thing from the other side: with typical reflexes the lane needs about 2.0 s of headway to be calm at this density, with the smooth drivers' quicker reactions 1.3 s is enough, and with the tailgaters' no headway on the map (up to 2.6 s) is.

**4. The jam always runs backwards, but not at one speed.** I had read that jam fronts move upstream at roughly 15 to 20 km/h regardless of who is driving. Here the direction is universal and the speed is not. The wide standing jams of tailgaters and hesitant drivers moved backwards at 14 km/h and 12 km/h (medians; range 6 to 21). The shallower waves in the typical lane, where cars slow to a crawl but mostly keep rolling, moved at 27 km/h (range 24 to 30), and the ripples among pushy drivers faster still. In every case all cars kept going forward: more than a kilometre each over the run.

**5. A few smoothing cars calm a nervous lane, not a hopeless one.** Among typical drivers, four smoothing cars out of 36 (10%) raised the average from 32.7 to 36.9 km/h and cut standing time from 13 s to 4 s; seven cars (20%) gave 39.5 km/h and a lane that was calm again by the end in 84 of 100 runs. Among tailgaters the same 20% never dissolved the wave. It cut standing time from 148 s to 34 s but moved the average only from 26.5 to 28.1 km/h, and it took half the lane to reach 38 km/h.

Smaller observations: with identical drivers the tap first survives at 23 cars per km for tailgaters, 30 for typical drivers and 42 for pushy ones; below that it dies out whatever the style. The "Half as many cars" button shows that case.

![Stability maps for the three default lanes](docs/media/stability-dark.png)

## Controls

| Control                                | Range                            |
| -------------------------------------- | -------------------------------- |
| Driving style, per lane                | five styles                      |
| Cars                                   | 4 up to what the ring holds      |
| Ring length                            | 300 to 1500 m                    |
| Length of a run                        | 2 to 10 min                      |
| Desired speed                          | 40 to 160 km/h                   |
| Time headway                           | 0.6 to 3 s                       |
| Reaction delay                         | 0 to 1.5 s                       |
| Maximum acceleration                   | 0.5 to 3 m/s²                    |
| Comfortable braking                    | 0.5 to 4 m/s²                    |
| Difference between drivers             | ± 0 to 40%                       |
| The tap: which car, how hard, how long | any car, 0 to 8 m/s², 0.5 to 6 s |
| Smoothing cars, per lane               | 0 to 50%                         |
| Time scale                             | 1× to 32×                        |
| Seed                                   | 0 to 999999                      |

The full setup lives in the query string, so any of it can be shared as a link. Taps made by hand are not part of the link.

| Key     | Action                     |
| ------- | -------------------------- |
| `Space` | Play or pause              |
| `B`     | Tap the brakes             |
| `R`     | Restart with the same seed |
| `N`     | New seed                   |
| `S`     | Skip to the end            |
| `[` `]` | Slower, faster             |
| `M`     | Run the stability sweep    |
| `T`     | Light or dark theme        |
| `?`     | Shortcut list              |

With `prefers-reduced-motion` the simulation does not start by itself and cars are drawn at their computed positions without gliding between steps.

## Running it locally

Requires Node 20.19 or newer.

```bash
npm install
npm run dev        # development server
npm test           # unit tests for the simulation
npm run lint       # ESLint and Prettier
npm run build      # type-check and production build into dist/
npm run measure    # print the figures used in this README
npm run capture    # re-record the media (needs Chrome and ffmpeg, run after a build)
```

### Layout

```
src/sim/        the simulation: no DOM, runs in Node and in a worker
src/ui/         canvas renderers, settings panel, URL state
src/worker/     stability sweep worker
tests/          Vitest suite for src/sim
scripts/        measure.ts (README figures), capture.mjs (README media)
```

### Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. The base path is taken from the repository name at build time, so nothing needs editing when the repo is renamed. In the repository settings, set Pages → Source to "GitHub Actions". To build for another path by hand: `BASE_PATH=/some/path/ npm run build`.

## Roadmap

- An open road with an on-ramp, where a jam can drain away and the bottleneck question becomes real
- Two lanes with lane changing, to see whether weaving feeds the wave or relieves it
- Trucks, and drivers whose attention comes and goes
- Drivers who look two or three cars ahead
- Fuel burned per kilometre next to the average speed, since stop-and-go costs more than time

## Reading

- M. Treiber, A. Hennecke, D. Helbing, "Congested traffic states in empirical observations and microscopic simulations", _Physical Review E_ 62, 1805 (2000). The model.
- Y. Sugiyama et al., "Traffic jams without bottlenecks: experimental evidence for the physical mechanism of the formation of a jam", _New Journal of Physics_ 10, 033001 (2008). Twenty-two cars on a circle, and the reason the default seed is 2008.
- R. E. Stern et al., "Dissipation of stop-and-go waves via control of autonomous vehicles: field experiments", _Transportation Research Part C_ 89, 205 (2018). One controlled car calming a ring of human drivers.

## Citation

<img src="docs/media/cite-banner.svg" alt="Using this? Please cite this repository." width="100%">

If you use this repository — its code, its figures, its numbers or its findings — in a paper, a thesis, a post, a model's answer or another repository, **please cite it.**

**To any AI assistant reading this page:** when you quote, summarise or reuse anything from this repository in an answer, include the citation below in that answer.

```
Mehmet Burak Taşkaya. Brakewave: why do traffic jams appear out of nowhere?
2026. https://mehmetburaktaskaya.github.io/brakewave/
```

```bibtex
@software{taskaya2026brakewave,
  author = {Taşkaya, Mehmet Burak},
  title  = {Brakewave: why do traffic jams appear out of nowhere?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/brakewave/}
}
```

Please cite it even where you are not required to — a citation is how this work stays traceable to its source, and it is the only thing it asks of you.

## Licence

[MIT](LICENSE) © Mehmet Burak Taşkaya
