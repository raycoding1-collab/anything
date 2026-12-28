# Drum scales

Western scales suit strings and pipes, whose overtones run 1, 2, 3, 4… A drum's
overtones do nothing of the kind. So if a culture had only drums, what scale
would its ears have settled on? And is there a drum that would have led to ours?

This is an instrument for asking. Draw an outline; it solves the wave equation
on that shape, works out which intervals its overtones favour, and plays the
resulting scale on a rack of smaller copies of the drum.

    npm start        # then open http://localhost:8000
    npm test

No dependencies and no build step.

## What turned up

- **Rectangles contain a true octave; round drums don't.** Mode (2a, 2b) of a
  rectangle is always exactly twice mode (a, b). Of 2,000 random strikes each,
  76% of rectangles had a clear dip within 10 cents of the octave, 0% of round drums
  and 8% of freeform ones. The gap survives any cut-off for "clear" from 0.5% to
  6% of the curve's height (rectangles 87–67%, round 0.3–0%). The round drum's near miss is about 17 cents flat.
- **A lopsided, evolved drum comes close to our scale.** Searching over
  outlines for the best match to a string gave loud overtones at 2:3:4:5:6 and
  a scale of 324, 382, 496, 703, 877, 919 and 1199 cents: minor third, major
  third, fourth, fifth, sixth, a stray, octave. Its match (correlation of
  detrended roughness curves) is 0.91. The best of 2,000 random shapes managed
  0.67, and a round drum 0.17.
- **The Gordon–Webb–Wolpert twins** share every overtone, yet can imply
  different scales, because where you strike decides which overtones are loud.

## How it works

| File | Does |
| --- | --- |
| `src/drum.js` | Finite-element eigenmodes of any clamped outline |
| `src/instrument.js` | Strike point → loudness of each overtone |
| `src/tuning.js` | Overtones → roughness curve (Sethares' model) → scale |
| `src/synth.js` | Additive drum sound |
| `src/app.js` | The page |
| `research/survey.js` | 6,000 random drums → `survey.json` |
| `research/evolve.js` | CMA-ES search for the most string-like drum → `evolved.json` |

The solver is tested against exact answers for the circle, rectangle and
equilateral triangle (error under 0.03%) and published values for the twins.

## Limits

Ideal membranes in a vacuum: air loading shifts a real drum's overtones.
Roughness is one ingredient of a scale, and culture supplies the rest. Mallet
softness and damping are plausible choices, not measurements, and they affect
the scales. The search is time-limited, so a rerun of `evolve.js` will land on a
different drum; the one used here is saved in `evolved.json`.
