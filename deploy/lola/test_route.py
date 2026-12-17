"""Regression tests for the existing panel route. No system Nginx writes."""
from hashlib import sha256
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import call, patch

import route


class PanelRouteTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.site = root / 'paspas'
        self.snippet = root / 'paspas-office-panel.conf'
        self.marker = '    # Paspas ERP Backend API (/api/)'
        self.site.write_text(self.marker + '\n    include snippets/paspas-office-panel.conf;\n')
        self.original = route.panel.replace('    proxy_ssl_verify_depth 3;\n', '').encode()
        self.assertEqual(sha256(self.original).hexdigest(), route.PREVIOUS_PANEL_SHA256)
        self.snippet.write_bytes(self.original)
        self.snippet.chmod(0o644)
        paths = patch.object(route, 'Path', return_value=root)
        paths.start()
        self.addCleanup(paths.stop)
        run = patch.object(route.subprocess, 'run')
        self.run = run.start()
        self.addCleanup(run.stop)

    def apply(self, mode):
        with patch.object(route, 'managed_file', side_effect=lambda path: path.is_file()):
            route.install_locked('panel', mode, 'paspas', self.marker, route.panel)

    def test_existing_installation(self):
        before = self.site.read_bytes()
        self.apply('kuru')
        self.run.assert_not_called()
        self.assertEqual(self.snippet.read_bytes(), self.original)
        with self.assertRaises(SystemExit):
            self.apply('dogrula')
        self.apply('uygula')
        self.assertEqual(self.site.read_bytes(), before)
        self.assertEqual(self.snippet.read_text(), route.panel)
        self.assertIn('proxy_ssl_verify on;', route.panel)
        self.assertIn('proxy_ssl_verify_depth 3;', route.panel)
        self.assertIn('auth_request /_paspas_office_access;', route.panel)
        self.assertIn('proxy_ssl_name sunplex.tech;', route.panel)
        self.assertEqual(self.snippet.stat().st_mode & 0o777, 0o644)
        self.apply('dogrula')
        self.apply('uygula')
        check = call(['nginx', '-t'], check=True)
        reload_nginx = call(['systemctl', 'reload', 'nginx'], check=True)
        self.assertEqual(self.run.call_args_list, [check, reload_nginx, check, check])

    def test_unknown_configuration_is_preserved(self):
        previous = self.original + b'# custom\n'
        self.snippet.write_bytes(previous)
        with self.assertRaises(SystemExit):
            self.apply('uygula')
        self.run.assert_not_called()
        self.assertEqual(self.snippet.read_bytes(), previous)

    def test_failed_validation_or_reload_restores_previous_configuration(self):
        failure = subprocess.CalledProcessError(1, ['nginx'])
        for sequence in ([failure], [None, failure]):
            self.run.side_effect = sequence
            with self.assertRaises(subprocess.CalledProcessError):
                self.apply('uygula')
            self.assertEqual(self.snippet.read_bytes(), self.original)

    def test_fresh_installation(self):
        self.site.write_text(self.marker + '\n')
        self.snippet.unlink()
        self.apply('uygula')
        self.assertEqual(self.snippet.read_text(), route.panel)
        self.assertEqual(self.site.read_text().count('include snippets/paspas-office-panel.conf;'), 1)
        self.apply('dogrula')


if __name__ == '__main__':
    unittest.main()
