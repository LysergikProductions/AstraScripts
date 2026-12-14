# RoomFingerprint

Compare how quickly a single handclap fades in different rooms or at different positions. This is a rough acoustic estimate. A phone mic, automatic gain, lossy encoding and the clap itself all influence the result.

## Try it

1. **Load demo** shows a deterministic synthetic response with an exponential tail set to 0.84 s. Two peaks were inserted 12 ms and 30 ms after the direct impulse.
2. Choose or drop a short file, or press **Record 5 s** and grant microphone access. Wait for the cue, clap once, then keep still. For a long decay, capture a longer WAV separately.
3. Compare two or three claps before changing positions. Keep the recording level and placement consistent. If the estimates disagree, check for clipping, microphone processing or a second sound.
4. **Save JSON** exports the measurements, source name, fit coefficients and any warnings. Only results are exported. No audio is played, uploaded or saved.

The file limit is 32 MiB and the decoded audio must last 0.4–30 s. Use a short PCM WAV if your browser cannot decode the original format. The browser resamples to 48 kHz and the app reads the first channel. Microphone capture uses the browser’s recorder and requests that gain control, noise suppression and echo cancellation be switched off. Browser support and permission vary. File import works independently of the microphone.

## Interpreting the chart

**RT60** is the time for a 60 dB decrease at the slope measured over a shorter interval. For example, a 20 dB decrease over 0.28 s gives an estimated 0.84 s for 60 dB. The dashed line extrapolates the fit. A high R² indicates a straight section on the plot, and cannot establish that the room was measured accurately.

The top trace emphasizes quiet arrivals with square-root amplitude scaling. The lower plot uses time from the largest absolute sample, taken as the direct arrival. The analysis removes DC and computes mean square energy in roughly 1 ms bins. It estimates background power from the median bin in the final fifth of the remaining signal, capped at 250 ms. Integration stops near the first sustained return to that floor or at the start of the background window, whichever comes first.

A reverse sum of bin power minus background power gives the Schroeder decay curve. A running maximum during reverse integration keeps it monotonic. The algorithm fits a straight line from −5 to −25 dB using least squares (T20), then computes `−60 / slope` in seconds. Guards reject poor fits, including a peak-to-background range below 35 dB, an endpoint less than 10 dB above background, an interval shorter than 15 ms or R² below 0.94. Strong secondary claps, repeated full-scale samples or a weak impulse can also suppress the result. These are heuristic checks. A recording ending before the room settles can still bias the estimate.

Approximate octave bands use two cascaded band-pass biquads per centre frequency. They require a fit spanning at least five cycles and are only evaluated after a usable broadband fit. Expect greater scatter at low frequencies and in narrow or highly reflective spaces.

**Early arrivals** are local peaks 3–80 ms after the largest sample. The detector seeks peaks at least three times the nearby median peak amplitude and within 30 dB of the direct peak. It keeps up to five candidates separated by more than 2.5 ms. The extra travel distance uses 343 m/s as a rough speed of sound. For example, a 12 ms delay suggests an extra 4.12 m of travel. Source position, microphone position and the path geometry are unknown. The table cannot identify specific walls.

For background on the T20 convention and room measurement limitations, see the [Room EQ Wizard manual](https://www.roomeqwizard.com/REWhelp.pdf). RoomFingerprint uses its own approximate analysis and has no calibration or standards certification.

## Test

Run `node --test tests/room.test.js` from the project root. This exercises a numerical reference, different rates and decay times, polarity, DC offsets, clipping, noise, multiple impacts and invalid recordings.
