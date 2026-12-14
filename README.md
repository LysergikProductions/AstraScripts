# AstraScripts

Six small programs you can run offline. Try to fool a predictor, find a rule with one more question, or measure how long a handclap lingers.

[Download the complete ZIP](https://github.com/LysergikProductions/AstraScripts/archive/refs/heads/main.zip) · [Get just the launcher](https://raw.githubusercontent.com/LysergikProductions/AstraScripts/main/index.html)

On Windows, right-click the ZIP, select **Extract All**, open the extracted folder and double-click **index.html**. The launcher contains all six tools. You can also save the launcher by itself and open it in a recent desktop browser. No server, extensions or package installation are needed.

![AstraScripts launcher with six illustrated tools](docs/toolbox.jpg)

## Pick a first experiment

| Program | Try this | Details |
| --- | --- | --- |
| [RuleDetective](standalone/RuleDetective.html) | In the five-rule demo, give it `12 = 3`. Then switch to all 535 rules and see what else fits. | [How it chooses a question](docs/rules.md) |
| [HumanRandom](standalone/HumanRandom.html) | Alternate left and right for 50 moves. Then try to beat the predictor with 50 choices of your own. | [How it learns](docs/human.md) |
| [RoomFingerprint](standalone/RoomFingerprint.html) | Record one handclap in two rooms and compare their estimated reverberation times by frequency. | [Recording tips and limits](docs/room.md) |
| [BugShrinker](standalone/BugShrinker.html) | Shrink a JSON document while preserving a duplicate key. Try the Python companion on a real failing test. | [Browser and command line](docs/bugs.md) |
| [Coincidence](standalone/Coincidence.html) | Compare ten heads starting on a specific toss with ten heads anywhere in 1,000 tosses. | [Probability models](docs/odds.md) |
| [CoreBench](standalone/CoreBench.html) | Compare one worker with several, save a baseline and repeat after changing your power mode. | [Benchmark method](docs/cpu.md) |

The [standalone folder](standalone/) holds a self-contained HTML file for each program. Use **Download raw file** on a file's GitHub page to take just that tool with you. **Field guide** inside each program explains the controls.

## Local use

- The web tools process inputs on your device. They make no external requests during calculations. The **Source code** link opens GitHub if you follow it. Save any results you want to keep before switching tools.
- RoomFingerprint asks for microphone permission when you choose **Record 5 s**. If your browser blocks recording, load a short WAV file. A handclap gives a rough estimate that depends on the microphone and its placement.
- CoreBench creates a short burst of CPU load when you start it. The measurements include the browser's JavaScript engine and worker scheduling. Keep the tab visible and use the same settings for comparisons.
- The optional [Python reducer](tools/bugshrinker.py) runs a local command with your permissions. Use it only with a trusted test program and controlled inputs. The browser version uses built-in checks.

## Development

Edit the algorithms and controls in [tools](tools/) and the shared layout in [ui](ui/). The HTML files are generated. Use Python 3.8 or newer to rebuild them. The unit tests use the Python standard library and Node.js 22 or newer.

```sh
python build.py
python build.py --check
node --test
python -m unittest discover -s tests
```

To exercise the launcher, exports, benchmark controls and mobile layouts, run the optional browser checks. These run the quick CPU benchmark twice.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser_smoke.py
```

The browser tests also accept an installed Chromium executable via the `ASTRA_CHROMIUM` environment variable.
