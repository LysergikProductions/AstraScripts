#!/usr/bin/env python3
"""Reduce a test case while preserving a trusted local program's failure."""
import argparse
from dataclasses import dataclass
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile


class ReductionError(Exception):
    """The failure could not be evaluated reliably."""


@dataclass(frozen=True)
class Result:
    data: bytes
    checks: int
    complete: bool
    phase: str


def minimize(data, reproduces, unit='both', budget=400):
    """Try chunk deletions, ending at single deletions. Reserve a final replay."""
    if unit not in ('lines', 'characters', 'both', 'bytes') or budget < 2:
        raise ValueError('Use a valid unit and a budget of at least two tests.')
    if unit in ('characters', 'both'):
        data.decode('utf-8')  # Fail before executing any tests on non-UTF-8 input.
    if not reproduces(data):
        raise ReductionError('The original input did not reproduce the selected failure.')
    checks = 1
    complete = True
    phases = ('lines', 'characters') if unit == 'both' else (unit,)
    for phase in phases:
        if phase == 'lines':
            items, encode = data.splitlines(keepends=True), b''.join
        elif phase == 'characters':
            items, encode = data.decode('utf-8'), str.encode
        else:
            items, encode = data, bytes

        divisions = 2
        while items:
            parts = min(divisions, len(items))
            for index in range(parts):
                if checks >= budget - 1:
                    complete = False
                    break
                start = index * len(items) // parts
                end = (index + 1) * len(items) // parts
                candidate = items[:start] + items[end:]
                probe = encode(candidate)
                checks += 1
                if reproduces(probe):
                    data = probe
                    # A deletion can join previously separate CR and LF endings.
                    items = probe.splitlines(keepends=True) if phase == 'lines' else candidate
                    divisions = max(2, parts - 1)
                    break
            else:
                if parts == len(items):  # Every single deletion tested on this input.
                    break
                divisions = min(len(items), parts * 2)
            if not complete:
                break
        if not complete:
            break
    if not reproduces(data):
        raise ReductionError('The final replay failed. Check for intermittent behavior.')
    return Result(data, checks + 1, complete, phase)


def contains_marker(stream, marker):
    """Allow the marker to straddle a block boundary without keeping the full log."""
    stream.seek(0)
    tail = b''
    while True:
        block = stream.read(65536)
        if not block:
            return False
        block = tail + block
        if marker in block:
            return True
        tail = block[1 - len(marker):] if len(marker) > 1 else b''


def make_test(command, filename, exit_code, marker, timeout):
    """Pass explicit argument tokens directly to a local executable."""
    use_file = '{input}' in command

    def launch(argv, data, stream):
        try:
            result = subprocess.run(
                argv, input=None if use_file else data,
                stdin=subprocess.DEVNULL if use_file else None,
                stdout=stream, stderr=subprocess.STDOUT,
                timeout=timeout, check=False, shell=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise ReductionError(f'Test exceeded {timeout:g} seconds. No output saved.') from exc
        return (result.returncode == exit_code
                and (not marker or contains_marker(stream, marker)))

    def test(data):
        with tempfile.TemporaryDirectory(prefix='bugshrinker-') as folder:
            argv = command
            if use_file:
                path = Path(folder) / filename
                with path.open('xb') as candidate:
                    candidate.write(data)
                argv = [str(path) if token == '{input}' else token for token in command]
            if marker:
                with tempfile.TemporaryFile(dir=folder) as capture:
                    return launch(argv, data, capture)
            return launch(argv, data, subprocess.DEVNULL)
    return test


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    parser = argparse.ArgumentParser(
        description=__doc__,
        usage='%(prog)s INPUT -o OUTPUT --exit-code N [OPTIONS] -- PROGRAM [ARGS ...]',
        epilog=('Use trusted programs only. Each test executes the command. '
                'Read from stdin or pass {input} as a separate argument for a fresh file.'),
    )
    parser.add_argument('input', type=Path, help='original failing input')
    parser.add_argument('-o', '--output', required=True, type=Path, help='new output file')
    parser.add_argument('--exit-code', required=True, type=int, help='exact failure exit code')
    parser.add_argument('--contains', metavar='TEXT', default='',
                        help='require this UTF-8 fragment in combined stdout and stderr')
    parser.add_argument('--unit', choices=('lines', 'characters', 'both', 'bytes'),
                        default='both', help='both tries lines first, then Unicode characters')
    parser.add_argument('--budget', type=int, default=400,
                        help='maximum number of runs including original and replay (default 400)')
    parser.add_argument('--timeout', type=float, default=3.0,
                        help='seconds per run before aborting (default 3)')
    split = argv.index('--') if '--' in argv else len(argv)
    args = parser.parse_args(argv[:split])
    command = argv[split + 1:]
    if not command or command[0] == '{input}':
        parser.error('Provide a trusted executable after --.')
    if args.budget < 2 or not math.isfinite(args.timeout) or args.timeout <= 0:
        parser.error('Use a budget of at least 2 and a positive finite timeout.')
    if args.exit_code == 0 and not args.contains:
        parser.error('Provide --contains when matching an exit code of zero.')
    if os.path.lexists(args.output):
        parser.error('Output already exists. Choose a fresh path.')
    if not args.output.parent.is_dir():
        parser.error('The output directory does not exist.')
    if not args.input.is_file():
        parser.error('Choose an existing input file.')
    test = make_test(command, args.input.name, args.exit_code,
                     args.contains.encode('utf-8'), args.timeout)
    try:
        original = args.input.read_bytes()
        result = minimize(original, test, args.unit, args.budget)
        with args.output.open('xb') as output:
            output.write(result.data)
    except UnicodeDecodeError:
        parser.error('Input is not valid UTF-8. Try --unit bytes or --unit lines.')
    except (OSError, ReductionError, ValueError, OverflowError) as exc:
        parser.error(str(exc))
    except KeyboardInterrupt:
        print('Cancelled.', file=sys.stderr)
        return 130

    print(f'{len(original)} -> {len(result.data)} bytes in {result.checks} tests.')
    if result.complete:
        print(f'Checked every single deletion in {result.phase}. Saved to {args.output}')
        return 0
    print(f'Budget reached during {result.phase}. Saved the best replayed case to {args.output}')
    return 3


if __name__ == '__main__':
    sys.exit(main())
