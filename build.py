"""Assemble self-contained HTML applications using only Python's standard library."""
import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TOOLS = dict(rules='RuleDetective', human='HumanRandom', room='RoomFingerprint',
             bugs='BugShrinker', odds='Coincidence', cpu='CoreBench')


def read(path):
    return (ROOT / path).read_text(encoding='utf-8')


def assemble(solo=''):
    # Scripts use a separate tag each so they can also run in Node's test runner.
    sources = [read('tools/' + key + '.js') for key in ([solo] if solo else TOOLS)]
    app = ('' if solo else read('ui/art.js')) + '\n' + read('ui/app.js')
    if any('</script' in js.lower() for js in [app] + sources):
        raise ValueError('Escape inline script terminators before bundling.')
    values = {
        'CSS': read('ui/style.css'), 'APP': app, 'SOLO': solo,
        'TITLE': TOOLS.get(solo, 'AstraScripts'),
        'MODULES': '\n'.join('<script>\n' + js + '\n</script>' for js in sources)
    }
    return re.sub(r'%%([A-Z]+)%%', lambda m: values[m[1]], read('ui/shell.html'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Verify the launcher and all six standalone builds')
    parser.add_argument('--out', type=Path, default=ROOT, help='Output directory')
    args = parser.parse_args()
    pages = {'index.html': assemble()}
    pages.update({f'standalone/{name}.html': assemble(key) for key, name in TOOLS.items()})
    if args.check:
        stale = [file for file, html in pages.items() if not (args.out / file).is_file()
                 or (args.out / file).read_bytes() != html.encode('utf-8')]
        if stale:
            raise SystemExit('Run python build.py to rebuild ' + ', '.join(stale))
        print('All seven HTML files match the sources.')
        return
    (args.out / 'standalone').mkdir(parents=True, exist_ok=True)
    for file, html in pages.items():
        (args.out / file).write_bytes(html.encode('utf-8'))
    print('Built index.html and six portable HTML files.')


if __name__ == '__main__':
    main()
