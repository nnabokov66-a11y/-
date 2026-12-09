"""File persistence tests without creating a Tk window."""
import importlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
with tempfile.TemporaryDirectory() as directory:
    with patch.dict(os.environ, {'APPDATA':directory}):
        app_module = importlib.import_module('schedule_app_updated')


class StorageTests(unittest.TestCase):
    def make_app(self, path):
        app = app_module.App.__new__(app_module.App)
        app.save_path = str(path)
        app.D = app_module.demo()
        app.read_only_on_error = False
        app.load_error = None
        return app

    def test_atomic_save_and_previous_backup(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'data.json'
            app = self.make_app(path)
            self.assertTrue(app.save())
            previous = path.read_bytes()
            app.D['max_per_day'] = 8
            self.assertTrue(app.save())
            self.assertEqual(json.loads(path.read_text())['max_per_day'], 8)
            self.assertEqual(Path(str(path)+'.bak').read_bytes(), previous)
            self.assertEqual(list(Path(directory).glob('*.tmp')), [])

    def test_corrupt_original_is_never_overwritten_implicitly(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'data.json'
            path.write_text('{broken',encoding='utf-8')
            app = self.make_app(path)
            self.assertEqual(app.load()['classes'], [])
            self.assertTrue(app.read_only_on_error)
            self.assertFalse(app.save())
            self.assertEqual(path.read_text(), '{broken')

    def test_utf8_bom_legacy_file(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'data.json'
            path.write_text(json.dumps(app_module.demo()),encoding='utf-8-sig')
            app = self.make_app(path)
            self.assertEqual(app.load()['max_per_day'],7)
            self.assertFalse(app.read_only_on_error)

    def test_write_error_is_reported(self):
        app = self.make_app('/this-folder-does-not-exist/data.json')
        with patch.object(app_module.messagebox,'showerror') as alert:
            self.assertFalse(app.save())
            alert.assert_called_once()

    def test_local_server_serves_only_public_assets(self):
        from start_web import AppHandler
        handler = AppHandler.__new__(AppHandler)
        for path, expected in [('/', True), ('/index.html', True), ('/assets/app.js', True), ('/assets/icon.svg', True), ('/README.md', False), ('/supabase_schema.sql', False), ('/assets/../supabase_schema.sql', False), ('/assets/%2e%2e/schedule_app_updated.py', False), ('/assets/not-found.js', False)]:
            handler.path = path
            self.assertEqual(handler.public_path(), expected, path)

    def test_print_handles_cancelled_slots_and_escapes_subject(self):
        html=app_module.print_html([{'name':'9А','wd':[0],'days':[[None,'<История>','ОКНО']]}])
        self.assertIn('&lt;История&gt;',html)
        self.assertNotIn('<История>',html)
        self.assertIn('—',html)


if __name__ == '__main__':
    unittest.main()
