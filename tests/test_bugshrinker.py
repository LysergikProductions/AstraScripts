import io
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import bugshrinker as bugs


class Minimize(unittest.TestCase):
    def test_line_and_character_passes(self):
        content = 'aa\r\nkeep 🐝\r\ncc'.encode()
        test = lambda x: '🐝'.encode() in x
        self.assertEqual(bugs.minimize(content, test, 'lines').data, 'keep 🐝\r\n'.encode())
        result = bugs.minimize(content, test)
        self.assertEqual(result.data, '🐝'.encode())
        self.assertTrue(result.complete)
        self.assertEqual(result.phase, 'characters')

    def test_line_deletion_joins_crlf(self):
        matches = {b'a\rb\n\nc', b'a\r\nc', b'c'}
        result = bugs.minimize(b'a\rb\n\nc', matches.__contains__, 'lines')
        self.assertEqual(result.data, b'c')
        self.assertTrue(result.complete)

    def test_invalid_utf8_binary(self):
        content = b'\x00\xff\x05\x00\x07'
        test = lambda x: b'\xff' in x
        with self.assertRaises(UnicodeDecodeError):
            bugs.minimize(content, test, 'characters')
        self.assertEqual(bugs.minimize(content, test, 'bytes').data, b'\xff')

    def test_budget_and_final_replay(self):
        seen = []
        def oracle(data):
            seen.append(data)
            return b'X' in data
        result = bugs.minimize(b'abXc', oracle, 'bytes', 3)
        self.assertFalse(result.complete)
        self.assertEqual(result.data, b'Xc')
        self.assertEqual(seen, [b'abXc', b'Xc', b'Xc'])
        self.assertEqual(result.checks, len(seen))
        self.assertTrue(bugs.minimize(b'X', oracle, 'bytes', 3).complete)
        self.assertEqual(bugs.minimize(b'X', lambda v: True, 'lines').data, b'')

    def test_unreliable(self):
        answers = iter([True, False])
        with self.assertRaisesRegex(bugs.ReductionError, 'replay'):
            bugs.minimize(b'X', lambda s: next(answers), 'bytes', 2)

    def test_marker_on_block_boundary(self):
        self.assertTrue(bugs.contains_marker(io.BytesIO(b'a' * 65535 + b'XYZ'), b'XYZ'))
        self.assertFalse(bugs.contains_marker(io.BytesIO(b'a' * 65536 + b'XZ'), b'XYZ'))


class Command(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.TemporaryDirectory()
        self.addCleanup(self.home.cleanup)
        self.source = Path(self.home.name, 'case with spaces.txt')
        self.source.write_bytes(b'z\nX\n')
        self.out = self.source.with_name('result.txt')

    def invoke(self, command, *options):
        return subprocess.run(
            [sys.executable, str(ROOT / 'tools/bugshrinker.py'), str(self.source),
             '--exit-code', '7', '--contains', 'DETAIL', '-o', str(self.out), *options,
             '--', sys.executable, '-c', *command],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=30)

    def test_stdin_and_exclusive_output(self):
        cmd = ['import sys; print("DETAIL", file=sys.stderr); '
               'sys.exit(7 if "X" in sys.stdin.read() else 0)']
        result = self.invoke(cmd)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.out.read_bytes(), b'X')
        self.assertEqual(self.source.read_bytes(), b'z\nX\n')
        self.assertEqual(self.invoke(cmd).returncode, 2)
        self.assertEqual(self.out.read_bytes(), b'X')

    def test_temp_file_and_budget(self):
        cmd = ['import sys,pathlib; f=pathlib.Path(sys.argv[1]); s=f.read_bytes(); '
               'f.write_bytes(b"edited"); print("DETAIL"); sys.exit(7 if b"X" in s else 0)',
               '{input}']
        result = self.invoke(cmd, '--budget', '3')
        self.assertEqual(result.returncode, 3, result.stderr)
        self.assertEqual(self.source.read_bytes(), b'z\nX\n')
        self.assertEqual(self.out.read_bytes(), b'X\n')

    def test_bad_marker_and_timeout(self):
        result = self.invoke(['import sys; sys.exit(7)'])
        self.assertIn('original input', result.stderr)
        self.assertFalse(self.out.exists())
        result = self.invoke(['import time; time.sleep(1)'], '--timeout', '0.05')
        self.assertIn('exceeded', result.stderr)
        self.assertFalse(self.out.exists())


if __name__ == '__main__':
    unittest.main()
