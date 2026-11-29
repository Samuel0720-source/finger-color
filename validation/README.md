# Synthetic development evaluation — 2026-11-02

The thumb tapping test was removed from the app on 2026-11-02, so its 20 scenarios were removed here too.

Run `npm run benchmark`. The seeded generator and every outcome are in this directory.
These 30 scenarios exercise numeric signals, not camera capture, MediaPipe landmark errors, patients, or diagnostic accuracy. They are a development suite, not a held-out validation dataset.

| Measurement | Scenarios | Outcome |
|---|---:|---|
| Catch-like finger-events | 20 | Mean absolute count error 0.25 events; 19/20 exact. Five positive scenarios: 20% mean percentage error. Fifteen zero-event scenarios: zero false flags. |
| Color step recovery | 10 | Mean absolute timing difference 8.55 seconds; mean percentage difference 37.911% relative to the known instantaneous return. This is primarily intentional trailing-average latency, not an estimate of clinical accuracy. |

Catching spans smooth cycles, pause-and-release cycles, single-frame spikes, and stationary signals, at 15/30/60 fps. The missed positive case is 15 fps: 0 of 5 events. The UI now withholds a catch score below 25 fps or when frame gaps exceed 100 ms. These thresholds reduce unsupported scoring; they do not establish a validated operating range. The table reports raw detector results before that gate, including the failure.

Color inputs return abruptly to baseline at 15–33 seconds, sampled every 0.25–2 seconds. The product explicitly describes a smoothed-signal time and 30-second confirmation. Do not subtract 8.55 seconds from real results: gradual recovery and lighting changes behave differently.

Mean = sum / number of observations. Count percentage error = abs(observed - expected) / expected * 100, averaged over positive scenarios. Percentage error is undefined for expected zero, so false-event counts are reported separately. Different units and denominators are not pooled into a single accuracy percentage.

## Required next validation

- Consented video recordings with manual event timestamps and multiple raters.
- Multiple devices, lighting conditions, hand positions and skin tones; report tracking failures and excluded attempts.
- Predeclared held-out evaluation of count error, false flags per minute, repeatability, and agreement of timing estimates.
- Clinical study before making any claim about sensitivity, specificity, disease probability, or normal ranges.

---

# Simulated population test — 2026-11-03

Run `npm run population`. Code: `population.mjs`. Every person and outcome: `population-results.json`.

**What it is.** 50 synthetic people with different skin types (Fitzpatrick I–VI, palm side), room light (daylight, warm indoor, cool office, dim), ages (18 to 75+), hand sizes and stiff (arthritis-like) fingers, and a known true state for each condition (Raynaud's none / primary / white-red only / secondary; trigger finger none or Green I–IV; carpal tunnel none / mild / moderate / severe).

- Skin color comes from a simple light-absorption model: melanin plus oxygenated and deoxygenated hemoglobin, using published absorption values (Prahl, OMLC) at the wavelengths a phone camera's red, green and blue pixels see. More melanin means less of the blood color change reaches the camera.
- Answers are imperfect: 8% "Not sure", 6% wrong, and darker-skinned people are often unsure whether their fingers turned blue.
- Joint angles get tracking jitter; dim light drops frames.

**What it compares.** The *reference* is the app's own criteria given perfect information (correct answers, noise-free camera). The *app* result uses the realistic inputs. When they differ, the test swaps in perfect answers or a perfect camera to find the cause. Each person has a fixed random stream, so the same 50 people make the same mistakes before and after a code change.

**What it is not.** Not real people, not real skin, not a clinical study. The reference is the app's criteria, not a doctor. It finds weaknesses in the code; it cannot show the app is accurate.

## Before and after the fixes (same 50 people)

| | Before (`30757ee`) | After |
|---|---|---|
| Raynaud's under-triage (app less urgent than reference) | 5 | 3 |
| Raynaud's: healthy people with a false color change | 4 of 16 (all in dim light) | 0 of 16 |
| Trigger finger under-triage | 0 | 0 |
| Carpal tunnel under-triage | 8 (6 caused by the camera) | 3 (2 by the camera) |

Over-triage (app more urgent) rose for Raynaud's from 3 to 7. All of it comes from simulated wrong answers to warning-sign questions, which now count even when the full criteria are not met. This is the intended safe direction.

## Problems found, and what changed

1. **"Not sure" ended the check as "unlikely".** Answering "Not sure" to the first Raynaud's or carpal tunnel question gave "unlikely", even when the camera had seen a white phase or Phalen's test was positive. Now only a clear "No" with no other evidence gives "unlikely".
2. **The urgent question could be hidden.** The Raynaud's warning-sign section, including the urgent "black finger" question, only appeared after a "Yes" to cold. It now appears after any answer.
3. **Warning signs depended on the blue phase.** Fingertip sores and secondary-cause signs were only checked when the full criteria were met. If the blue phase was missed, they were ignored. Sores now always mean "see a doctor soon", and secondary signs count with any color change.
4. **Dim light made healthy hands look like Raynaud's.** In dim light the color of a still hand wobbled by 5.0–7.4, compared with 1.5–3.9 in normal light. That is close to the phase threshold of 6, and noise alone marked all five fingers as changed in 4 of 4 healthy people. Recordings whose steady-hand noise is 4.5 or more (¾ of the threshold) are now not scored, and the user is asked for more light.
5. **Tracking jitter faked thumb touches.** A thumb that stopped just short of the little finger was often counted as a touch, which hid thumb weakness. A touch now needs 5 frames in a row (about 0.17 s) instead of 2.

## Still open (documented, not changed)

- **Blue phase on the darkest skin.** In 10 targeted episodes per cell, the blue phase was seen 10/10 on skin types I–IV under every light, but only 7–8/10 on type VI under indoor light. Melanin shrinks the blue change (5.5 vs the threshold of 6). The threshold was not lowered, because without real recordings the false alarms that would cause cannot be measured. The app's limits now say this, and a missed blue phase leads to "self-care, capture another episode", not "unlikely".
- **Dim light.** All 12 trigger-finger tests in dim light failed the quality gate, which needs 25+ fps and no gap over 100 ms. They were not scored rather than scored wrongly, but these users need brighter light.
- **Stiff fingers.** Arthritis-like stiffness can stop the thumb reaching the little finger, which the app reads as possible thumb weakness. The explanation now mentions joint stiffness. A doctor tells these apart.
- **One wrong answer to a warning-sign question escalates the advice.** This is by design: warning signs should not need two answers to count.

---

# Large simulated population test — 2026-11-28

`npm run population -- --n 10000` (any size; default 50) and `--seed <n>` for a different set of people.
The 50-person run hid three problems that only show up at scale. Each fix was chosen on the default seed
(20261103) and then checked once on 10,000 different people (seed 777001) that were not used for tuning.

| Measurement (10,000 people) | Before | After, tuning seed | After, held-out seed |
|---|---|---|---|
| Raynaud's: healthy people with a false color change | 176 / 3,200 (5.5%) | 2 / 3,200 | **0 / 3,200** |
| Trigger finger: catching seen in grade II (normal light) | 1,538 / 1,797 (85.6%) | 1,720 / 1,797 (95.7%) | **1,739 / 1,807 (96.2%)** |
| Trigger finger: healthy people wrongly flagged | 0 / 2,714 | 0 / 2,714 | **0 / 2,697** |

## What was wrong and what changed

1. **One noisy frame could mark a healthy finger as changed.** Color phases needed 2 of 3 neighbouring samples,
   but "finger involved" used the single highest sample of a 170 s recording. Under warm indoor light (exposure
   drift) the maximum of that noise crossed the threshold of 6 in 5.5% of healthy people. "Involved" now uses
   the same 2-of-3 rule (`src/assess/color-analysis.js`).
2. **Thumb catches were missed.** All 259 missed catches were thumbs (70% of grade II thumbs). The thumb's IP joint
   moves through about half the arc of a finger's PIP joint, so the fixed 25° snap was larger than the thumb could
   produce. The snap now scales with that finger's own range in the recording: 0.5 × (95th − 5th percentile angle),
   between 18° and 25° (`src/tests/trigger-test.js`). A sweep on 5,000 people:

   | Fraction, floor | Catching seen | Healthy flagged |
   |---|---|---|
   | 0.40, 15° | 96.8% | 11 / 1,355 |
   | 0.40, 18° | 96.6% | 4 / 1,355 |
   | 0.45, 18° | 96.6% | 3 / 1,355 |
   | **0.50, 18° (chosen)** | **96.5%** | **1 / 1,355** |
   | 0.55, 20° | 95.7% | 1 / 1,355 |

## Still open

- **Stiff thumbs.** Every remaining missed catch is a stiff (arthritis-like) thumb whose whole range is about 24°;
  its snap is smaller than tracking jitter, so it cannot be separated from noise without false flags.
- **Blue phase on the darkest skin.** Type VI: 431 / 666 (tuning seed) and 384 / 639 (held-out) blue phases seen,
  against 100% on types I–IV. Unchanged; it needs real recordings before the threshold is touched.
- **Under-triage from answers.** About 3.5% of people per condition, almost all from wrong or "not sure" answers
  to the symptom questions rather than from the camera.

These are simulated people and a model of skin optics. The numbers find weaknesses in the code; they are not
sensitivity or specificity on patients.

---

# Seeing the blue phase on dark skin: rule vs trained model — 2026-11-29

The open problem above: melanin shrinks the blue change, so the rule (2 of 3 frames ≥ 6 in the blue direction) misses
blue phases on dark skin. Measured on 10,000 simulated people with the per-finger export below, the rule caught
**36%** of real blue phases on Fitzpatrick VI and 87% on V (100% on I–III).

An XGBoost classifier was trained on per-finger color features (blue score the rule sees, the median CIELAB change
during the cold part of the episode, peak change, noise, skin type, light) of 10,000 simulated people (default seed),
with its threshold set on those training people to keep false alarms under 0.5%. It was then tested once on
10,000 different people (seed 777001):

| Held-out, involved fingers | Rule | XGBoost |
|---|---|---|
| Blue phase caught, all skin types | 87.1% | **100%** |
| Blue phase caught, Fitzpatrick VI | 36.0% | **100%** |
| Blue phase caught, Fitzpatrick V | 86.7% | **100%** |
| False alarms (white-red-only fingers called blue) | 0.03% (1 / 3,876) | 0.03% (1 / 3,876) |
| F1 | 0.931 | **1.000** |

What it means: in this skin-optics model the blue change on dark skin is still there, just below the fixed threshold
of 6, and a model that knows the skin type can find it. It does **not** show the app would see it on real dark skin:
the simulator's skin and noise are simple, and a perfect held-out score mostly says the simulated signal is clean.
The app keeps the rule until real recordings on Fitzpatrick V–VI exist. Results: `blue-model-results.json`.

    node validation/population.mjs --n 10000 --no-save --features data/train.csv
    node validation/population.mjs --n 10000 --seed 777001 --no-save --features data/test.csv
    python analysis/train_blue_model.py data/train.csv data/test.csv

## Speed of the color analysis

`node validation/population.mjs --n 10000 --no-save --bench` times only `analyzeColorRecording` on the 10,000
recordings (171 frames of 5 fingers each): **about 280,000 frames per second on one core** (0.6 ms per recording;
270K–285K over 3 runs, 2-vCPU Linux, Node 22). A phone camera gives 30 frames per second, so analysis is far from the
bottleneck; hand tracking is.
