"""The connection file names the receiver's frame size; the worker checks it."""

import pathlib
import tempfile
import unittest

import yaml
from worker import read_config

BASE = {
    "manifest_url": "https://castkit.example/d/display-01/castkit.json",
    "host": "display.local",
    "mac": "02:00:00:00:00:01",
    "secrets_path": "/run/secrets/esphome.yaml",
}


def read(**changes):
    with tempfile.TemporaryDirectory() as directory:
        path = pathlib.Path(directory, "display.yaml")
        path.write_text(yaml.safe_dump({**BASE, **changes}))
        return read_config(path)


class ReceiverViewportTests(unittest.TestCase):
    def test_absent_viewport_keeps_the_wt32_default(self):
        self.assertNotIn("viewport", read())

    def test_a_larger_receiver_names_its_size(self):
        config = read(viewport={"width": 800, "height": 480})
        self.assertEqual(config["viewport"], {"width": 800, "height": 480})

    def test_invalid_sizes_fail_at_startup(self):
        for viewport in (
            {"width": 800},
            {"width": 800, "height": 480, "scale": 2},
            {"width": "800", "height": 480},
            {"width": 0, "height": 480},
            {"width": 2048, "height": 480},
            {"width": 800.0, "height": 480},
            [800, 480],
        ):
            with self.subTest(viewport=viewport), self.assertRaises(ValueError):
                read(viewport=viewport)

    def test_presto_keeps_its_fixed_size(self):
        config = read(
            transport="esphome-presto", listen_port=9000, viewport={"width": 800, "height": 480}
        )
        self.assertEqual(config["viewport"], {"width": 480, "height": 480})


class PanelWiringTests(unittest.TestCase):
    def test_grounded_low_bits_is_an_optional_boolean(self):
        self.assertNotIn("has_grounded_low_bits", read())
        self.assertIs(read(has_grounded_low_bits=True)["has_grounded_low_bits"], True)
        self.assertIs(read(has_grounded_low_bits=False)["has_grounded_low_bits"], False)
        for value in ("true", 1, 0, None):
            with self.subTest(value=value), self.assertRaises(ValueError):
                read(has_grounded_low_bits=value)


if __name__ == "__main__":
    unittest.main()
