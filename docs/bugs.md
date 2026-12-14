# BugShrinker

Find a small input that still triggers the behavior you care about. The browser checks text locally. The Python companion can run your own test program against each smaller candidate.

## Try the browser example

1. Choose **Duplicate JSON key** and select **Example**. A batch record contains two `sku` properties. Many parsers quietly keep the second value.
2. Select **Shrink input**. The demo reduces the record to `{"sku":"","sku":""}`. The graph tracks the best character count over successive tests.
3. Choose **Required text fragments** and select **Example** again to try a log file. The two matching strings survive even when deleting the intervening text brings them together. Switch to **Lines only** to keep complete records.

**Duplicate JSON key** requires syntactically valid JSON. The reducer remembers the first duplicate name in the original. Each candidate needs that same name repeated inside one object somewhere in the document. It compares decoded key names, so `"x"` and `"\u0078"` match. Its object path and values may change.

**Required text fragments** accepts up to 64 different literal strings, one per line. Each must occur at least once in any order. Spaces and case matter. Empty lines are ignored. These checks preserve a symptom. To verify that a real application still fails, use the companion below.

The browser accepts UTF-8 files or pasted text up to 100,000 UTF-16 code units. Text fields normalize line endings to LF. Character mode removes Unicode code points, so a combined emoji or a letter with a combining mark can change. The test budget includes the original. **Cancel** or exhausting the budget leaves the smallest result found so far available to copy or save.

## Check a trusted local program

The standalone [Python companion](../tools/bugshrinker.py) uses the Python 3.8+ standard library. Use it only with a program you trust on inputs you control. Every test executes the program with your normal permissions in the current directory. It can write files, contact other systems or start subprocesses. Use an isolated test environment when those side effects matter. The reducer passes arguments directly without a command shell. Prefer executables or explicit interpreters over batch files.

For a self-contained example, put the following in a new file named `validator.py`.

```python
from pathlib import Path
import sys

data = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else sys.stdin.buffer.read()
if b"RETRY" in data and b"DUPLICATE" in data:
    sys.exit("Duplicate shipment")
```

Save the following text as `case.txt`.

```text
Job started
RETRY delivery
Queue resumed
DUPLICATE shipment
Job complete
```

From the repository root, run either example. Replace `python` with your Python 3 launcher as needed.

**Standard input** sends the candidate bytes to the program on stdin.

```sh
python tools/bugshrinker.py case.txt -o small.txt --exit-code 1 --contains "Duplicate shipment" -- python validator.py
```

**Temporary file** substitutes a fresh copy for the separate `"{input}"` argument and closes stdin. This example keeps whole lines.

```sh
python tools/bugshrinker.py case.txt -o lines.txt --unit lines --exit-code 1 --contains "Duplicate shipment" -- python validator.py "{input}"
```

- `--exit-code` must match exactly. For better specificity add `--contains`, a case-sensitive UTF-8 fragment required in the combined standard output and standard error. An exit code of zero requires a nonempty fragment.
- `--unit` supports `both` (lines, then characters), `lines`, `characters` and `bytes`. Character passes require valid UTF-8. The CLI preserves original bytes and line endings unless deleted by the reducer.
- `--timeout` defaults to 3 seconds per process. A timeout aborts the run. The timeout applies to the direct child and cannot guarantee cleanup of child processes it spawns.
- `--budget` defaults to 400 process runs, including the original and a final replay. Use `-o` to select a fresh file. Existing files are never overwritten by the reducer.
- The CLI returns 0 after a completed reduction, 3 when it saved a replayed partial result at the budget limit, 2 for errors and 130 on interruption. A failure to reproduce on the original or final replay prevents saving.

## Interpreting the result

Both versions try deleting contiguous chunks. Each successful deletion becomes the new starting point. When all candidate deletions fail, the next pass uses smaller chunks. A completed run verifies that no **single** remaining unit can be deleted while keeping the condition true. In the two-pass mode this final guarantee applies to characters. A smaller solution could exist if you deleted multiple units at once or tried a different order. Intermittent failures invalidate the guarantee even when the final replay succeeds.
