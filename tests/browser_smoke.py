"""Optional integration tests. Install Python Playwright with Chromium to run these."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
NAMES = dict(rules='RuleDetective', human='HumanRandom', room='RoomFingerprint',
             bugs='BugShrinker', odds='Coincidence', cpu='CoreBench')


def exercise(page, tool, output):
    loc = page.locator

    def download(selector, name):
        with page.expect_download() as event:
            loc(selector).click()
        path = output / name
        event.value.save_as(path)
        return path

    loc('#open-guide').click()
    expect(loc('#guide-title')).to_have_text(NAMES[tool])
    if tool == 'human':
        page.keyboard.press('ArrowRight')
        expect(loc('#hr-progress')).to_have_text('Ready')
    page.keyboard.press('Escape')
    if tool == 'rules':
        loc('#rd-lib').select_option('demo')
        expect(loc('#rd-x')).to_have_value('12')
        loc('#rd-y').fill('3')
        loc('#rd-form button').click()
        expect(loc('#rd-table')).to_contain_text('Digit sum')
        assert loc('#rd-table tbody tr').count() == 1
        assert json.loads(download('#rd-save', 'rules.json').read_text())
    elif tool == 'human':
        loc('#hr-length').select_option('50')
        for _ in range(25):
            page.keyboard.press('ArrowLeft')
            page.keyboard.press('ArrowRight')
        expect(loc('#hr-progress')).to_have_text('Round complete')
        assert float(loc('#hr-rate').inner_text().strip('%')) >= 90
        rows = download('#hr-save', 'human.csv').read_text().splitlines()
        assert len(rows) == 51 and rows[-1].startswith('50,1,')
        loc('#hr-reset').click()
        expect(loc('#hr-progress')).to_have_text('Ready')
    elif tool == 'room':
        expect(loc('[data-time]')).to_contain_text('0.84')
        expect(loc('[data-peaks]')).to_contain_text('12.0')
        report = json.loads(download('[data-export]', 'room.json').read_text())
        assert 'T20' in report['method']
    elif tool == 'bugs':
        loc('#bs-run').click()
        expect(loc('#bs-save')).to_be_enabled()
        assert loc('#bs-result').input_value() == '{"sku":"","sku":""}'
        loc('#bs-mode').select_option('text')
        loc('#bs-demo').click()
        loc('#bs-run').click()
        expect(loc('#bs-save')).to_be_enabled()
        for fragment in loc('#bs-required').input_value().splitlines():
            assert fragment in loc('#bs-result').input_value()
    elif tool == 'odds':
        expect(loc('[data-summary]')).to_contain_text('63.21%')
        loc('[data-mode=streak]').click()
        expect(loc('[data-summary]')).to_contain_text('38.54%')
        loc('[data-mode=birthday]').click()
        expect(loc('[data-summary]')).to_contain_text('50.73%')
    elif tool == 'cpu':
        loc('#cb-start').click()
        loc('#cb-cancel').click()
        expect(loc('#cb-status')).to_contain_text('stopped')
        loc('#cb-start').click()
        expect(loc('#cb-status')).to_contain_text('Every batch passed', timeout=30000)
        result = download('#cb-export', 'cpu.json')
        report = json.loads(result.read_text())
        assert len(report['series']) == (4 if report['workers'] > 1 else 2)
        assert all(len(row['samples']) == 3 for row in report['series'])
        loc('#cb-pin').click()
        loc('#cb-clear').click()
        loc('#cb-file').set_input_files(result)
        expect(loc('#cb-clear')).to_be_visible()
        expect(loc('#cb-chart')).to_contain_text('+0.0%')
        loc('#cb-start').click()
        loc('#cb-cancel').click()
        expect(loc('#cb-export')).to_be_enabled()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')


def main():
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(executable_path=os.getenv('ASTRA_CHROMIUM'))
        page = browser.new_page(viewport={'width': 1366, 'height': 800})
        page.set_default_timeout(5000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('request', lambda r: errors.append(r.url) if r.url.startswith('http') else None)
        page.goto((ROOT / 'index.html').as_uri())
        page.locator('[data-category=Experiments]').click()
        expect(page.locator('.card')).to_have_count(3)
        page.locator('[data-category=All]').click()
        expect(page.locator('.card')).to_have_count(6)
        for tool in NAMES:
            page.locator(f'.card[href="#{tool}"]').click()
            exercise(page, tool, Path(tmp))
            if tool == 'cpu':
                page.locator('#cb-start').click()
            page.locator('#back-link').click()
            expect(page.locator('.card')).to_have_count(6)
            print('Launcher passed', tool)
        page.set_viewport_size({'width': 360, 'height': 800})
        for tool, name in NAMES.items():
            page.goto((ROOT / 'standalone' / (name + '.html')).as_uri())
            exercise(page, tool, Path(tmp))
            print('Standalone passed', tool)
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
