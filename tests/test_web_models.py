"""Regression tests for the shared itch.io release cache."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from etc.tools import optimize_glb as glb


class WebModelTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        report = self.root / "build/optimized-glb/optimization-report.json"
        environment = patch.multiple(glb, ROOT=self.root, REPORT=report)
        environment.start()
        self.addCleanup(environment.stop)
        self.models = ["assets/models/a.glb", "assets/models/b.glb"]
        (self.root / "assets/models").mkdir(parents=True)
        for name in self.models + ["assets/models/unlisted.glb"]:
            (self.root / name).write_bytes(b"original")

    def convert(self, source, destination, options):
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(b"optimized")
        return {
            "source": source.relative_to(self.root).as_posix(),
            "source_sha256": glb.sha256(source),
            "optimized_sha256": glb.sha256(destination),
        }

    def test_cold_warm_and_partial_rebuild(self):
        files = self.models + ["assets/manifest.json", "assets/models/notes.txt"]
        with patch.object(glb, "process", side_effect=self.convert) as convert:
            paths = glb.ensure_web_models(files)
            self.assertEqual(list(paths), self.models)
            self.assertEqual(convert.call_count, 2)
            self.assertEqual(convert.call_args.args[2], glb.PRESETS["balanced"])
            self.assertEqual(glb.ensure_web_models(files), paths)
            self.assertEqual(convert.call_count, 2)
            a, b = self.models
            for name, path, contents in [(a, paths[a], b"corrupt"), (b, self.root / b, b"new source"),
                                         (b, paths[b], None)]:
                convert.reset_mock()
                if contents is None:
                    path.unlink()
                else:
                    path.write_bytes(contents)
                glb.ensure_web_models(files)
                convert.assert_called_once_with(self.root / name, paths[name], glb.PRESETS["balanced"])
                self.assertEqual(len(glb.read_cache()[2]), 2)
            self.assertEqual((self.root / a).read_bytes(), b"original")

    def test_preserves_manual_settings_and_retries_only_unfinished_files(self):
        options = dict(glb.PRESETS["conservative"], texture_size=1280)
        glb.save_report("conservative", options, [])
        a, b = self.models

        def fail_second(source, destination, settings):
            if source == self.root / b:
                raise RuntimeError("conversion failed")
            return self.convert(source, destination, settings)

        with patch.object(glb, "process", side_effect=fail_second):
            with self.assertRaisesRegex(RuntimeError, "conversion failed"):
                glb.ensure_web_models(self.models)
        self.assertEqual(list(glb.read_cache()[2]), [a])
        with patch.object(glb, "process", side_effect=self.convert) as convert:
            paths = glb.ensure_web_models(self.models)
            convert.assert_called_once_with(self.root / b, paths[b], options)

    def test_bad_report_is_rebuilt_but_bad_output_stops_the_build(self):
        glb.REPORT.parent.mkdir(parents=True)
        glb.REPORT.write_text("{")
        with patch.object(glb, "process", side_effect=self.convert):
            glb.ensure_web_models(self.models)
        self.assertEqual(len(glb.read_cache()[2]), 2)
        a = self.models[0]
        (glb.REPORT.parent / a).unlink()

        def invalid_hash(*args):
            return dict(self.convert(*args), optimized_sha256="invalid")

        with patch.object(glb, "process", side_effect=invalid_hash):
            with self.assertRaisesRegex(RuntimeError, "falha ao verificar"):
                glb.ensure_web_models(self.models)
