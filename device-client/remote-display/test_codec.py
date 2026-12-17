import hashlib
import io
import unittest
import zlib

import numpy as np
from codec import (
    dithered_rgb565,
    encode_frame,
    encode_presto_frame,
    presto_frame_pixels,
    receiver_encoded_capacity,
    receiver_rgb565,
    truncated_rgb565,
)
from PIL import Image


class CodecTests(unittest.TestCase):
    def test_raw_handoff_preserves_all_prior_dithered_and_flat_tile_pixels(self):
        image = Image.frombytes(
            "RGB",
            (480, 480),
            bytes((column * 17 + row * 31) % 256 for row in range(480) for column in range(1440)),
        )
        image.paste((20, 20, 20), (8, 8, 16, 16))
        image.putpixel((16, 16), (21, 21, 21))
        source = io.BytesIO()
        image.save(source, format="PNG")
        raw = presto_frame_pixels(source.getvalue())
        self.assertEqual(len(raw), 460800)
        # Frozen from the compressed-carrier encoder before the raw handoff.
        self.assertEqual(
            hashlib.sha256(raw).hexdigest(),
            "2c82ed44e7f2bfcf67eade69b24125980c9818dcc068f4d65a6e4a9383c75c0b",
        )
        self.assertEqual(zlib.decompress(encode_presto_frame(source.getvalue())), raw)

    def test_presto_matches_measured_framebuffer_and_exact_pixel_count(self):
        image = Image.new("RGB", (480, 480), "black")
        for index, color in enumerate([(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 255)]):
            image.putpixel((index, 0), color)
        source = io.BytesIO()
        image.save(source, format="PNG")
        decoded = zlib.decompress(encode_presto_frame(source.getvalue()))
        self.assertEqual(len(decoded), 480 * 480 * 2)
        # Presto v2.0.0: create_pen + pixel + memoryview yields these bytes.
        self.assertEqual(decoded[:8], bytes.fromhex("f80007e0001fffff"))
        self.assertEqual(decoded[8:], bytes(len(decoded) - 8))

    def test_presto_dither_is_stable_and_distributes_gray_between_adjacent_levels(self):
        source = io.BytesIO()
        image = Image.new("RGB", (480, 480), (20, 20, 20))
        image.putpixel((0, 0), (21, 21, 21))
        image.save(source, format="PNG")
        first = encode_presto_frame(source.getvalue())
        self.assertEqual(first, encode_presto_frame(source.getvalue()))
        raw = zlib.decompress(first)
        red_levels = {
            int.from_bytes(raw[offset : offset + 2], "big") >> 11 for offset in range(0, 32, 2)
        }
        self.assertEqual(red_levels, {2, 3})

    def test_rgb565_exact_color_and_size(self):
        image = Image.new("RGB", (480, 320), "black")
        for index, color in enumerate([(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 255)]):
            image.putpixel((index, 0), color)
        source = io.BytesIO()
        image.save(source, format="PNG")
        decoded = zlib.decompress(encode_frame(source.getvalue()))
        self.assertEqual(len(decoded), 480 * 320 * 2)
        self.assertEqual(decoded[:8], bytes.fromhex("f80007e0001fffff"))
        self.assertEqual(decoded[8:], bytes(len(decoded) - 8))

    def test_a_larger_receiver_gets_its_own_frame_size(self):
        image = Image.new("RGB", (800, 480), "black")
        image.putpixel((799, 479), (255, 255, 255))
        source = io.BytesIO()
        image.save(source, format="PNG")
        decoded = zlib.decompress(encode_frame(source.getvalue(), 800, 480))
        self.assertEqual(len(decoded), 800 * 480 * 2)
        self.assertEqual(decoded[-2:], bytes.fromhex("ffff"))
        # On a panel with grounded low bits, white is neutral: red and blue top out at
        # 31 (shown as 248), so green is 62 (also 248), not 63 (252).
        grounded = zlib.decompress(encode_frame(source.getvalue(), 800, 480, True))
        self.assertEqual(grounded[-2:], bytes.fromhex("ffdf"))
        with self.assertRaises(ValueError):
            encode_frame(source.getvalue())

    def test_an_esphome_receiver_dithers_gradients_and_keeps_flat_fills_exact(self):
        # A dark glow like Now Playing's: sixteen gray steps across 800 pixels.
        image = Image.new("RGB", (800, 480), (20, 20, 20))
        for column in range(800):
            for row in range(0, 8):
                shade = 16 + column * 16 // 800
                image.putpixel((column, row), (shade, shade, shade))
        source = io.BytesIO()
        image.save(source, format="PNG")
        first = encode_frame(source.getvalue(), 800, 480, True)
        self.assertEqual(first, encode_frame(source.getvalue(), 800, 480, True))
        pixels = np.frombuffer(zlib.decompress(first), dtype=">u2").reshape(480, 800)
        # The tile at columns 448-455 holds a step from gray 24 to 25, so it is dithered:
        # its pixels mix two adjacent red levels instead of one hard band edge.
        self.assertEqual({int(value) >> 11 for value in pixels[0:8, 448:456].flat}, {3, 4})
        # A flat tile rounds to the nearest shown level, 24, in all three channels.
        self.assertEqual({int(value) for value in pixels[100]}, {(3 << 11) | (6 << 5) | 3})

    def test_an_esphome_receiver_shows_every_gray_without_a_green_tint(self):
        # The panel shows red level q as 8q and green level q as 4q, so a neutral gray
        # needs green at exactly twice red, flat or dithered.
        flat = np.arange(256, dtype=np.uint8).repeat(64).reshape(256 * 8, 8)
        ramp = np.tile(np.arange(256, dtype=np.uint8), (8, 1))
        for gray in (flat, ramp):
            rgb = np.repeat(gray[:, :, None], 3, axis=2)
            pixels = np.frombuffer(receiver_rgb565(rgb), dtype=">u2").astype(np.int32)
            red, green, blue = pixels >> 11, (pixels >> 5) & 63, pixels & 31
            self.assertTrue(np.array_equal(red, blue))
            self.assertTrue(np.array_equal(green, 2 * red))
        # A dithered dark gray averages to its source level instead of truncating down.
        dark = np.full((8, 8, 3), 20, dtype=np.uint8)
        dark[0, 0] = 21
        pixels = np.frombuffer(receiver_rgb565(dark), dtype=">u2").astype(np.int32)
        self.assertAlmostEqual(float(np.mean(8 * (pixels >> 11))), 20, delta=0.5)

    def test_a_width_that_is_not_a_multiple_of_eight_is_dithered_and_cropped(self):
        ramp = np.arange(170, dtype=np.uint8)[None, :, None].repeat(13, axis=0).repeat(3, axis=2)
        pixels = np.frombuffer(receiver_rgb565(ramp), dtype=">u2").reshape(13, 170)
        # Padding fills the last partial tile, the crop removes it, and the whole tiles
        # match a frame that never needed padding, because the grid is screen-anchored.
        self.assertEqual(receiver_rgb565(ramp[:, :160]), pixels[:, :160].astype(">u2").tobytes())

    def test_a_frame_that_would_overflow_the_receiver_falls_back_until_it_fits(self):
        def png(rgb):
            source = io.BytesIO()
            Image.fromarray(rgb).save(source, format="PNG")
            return source.getvalue()

        def base64_length(encoded):
            return -(-len(encoded) // 3) * 4

        # Two narrow value bands: truncation fits in 160,000 base64 bytes, but both
        # rounded encodings split each band across two levels and do not.
        rng = np.random.default_rng(42)
        bands = rng.integers(0, 8, (320, 480, 3)) + 16 * rng.integers(0, 2, (320, 480, 3))
        bands = bands.astype(np.uint8)
        undithered = zlib.compress(receiver_rgb565(bands, is_dithered=False), 6)
        self.assertGreater(base64_length(undithered), 160000)
        encoded = encode_frame(png(bands), has_grounded_low_bits=True)
        self.assertEqual(zlib.decompress(encoded), truncated_rgb565(bands))
        self.assertLessEqual(base64_length(encoded), 160000)
        # Noise on levels that round up: the dithered frame overflows, but the rounded
        # undithered frame fits, and it is not the same as truncation.
        rng = np.random.default_rng(3)
        rounded = np.zeros((320, 480, 3), dtype=np.uint8)
        rounded[:250] = 5 + 8 * rng.integers(0, 4, (250, 480, 3))
        self.assertGreater(base64_length(zlib.compress(receiver_rgb565(rounded), 6)), 160000)
        undithered = receiver_rgb565(rounded, is_dithered=False)
        self.assertNotEqual(undithered, truncated_rgb565(rounded))
        encoded = encode_frame(png(rounded), has_grounded_low_bits=True)
        self.assertEqual(zlib.decompress(encoded), undithered)
        self.assertLessEqual(base64_length(encoded), 160000)
        # A gentle gradient fits dithered, so it is sent dithered, not rounded flat.
        y, x = np.mgrid[0:320, 0:480]
        ramp = np.repeat((20 + x // 5 + y // 7).astype(np.uint8)[:, :, None], 3, axis=2)
        grounded = zlib.decompress(encode_frame(png(ramp), has_grounded_low_bits=True))
        self.assertEqual(grounded, receiver_rgb565(ramp))
        self.assertNotEqual(grounded, receiver_rgb565(ramp, is_dithered=False))
        # Without the setting, the gradient gets the Presto quantizer, which is not
        # truncation, and the overflowing bands fall back to truncation.
        self.assertGreater(base64_length(zlib.compress(dithered_rgb565(bands), 6)), 160000)
        default = zlib.decompress(encode_frame(png(ramp)))
        self.assertEqual(default, dithered_rgb565(ramp))
        self.assertNotEqual(default, truncated_rgb565(ramp))
        self.assertEqual(zlib.decompress(encode_frame(png(bands))), truncated_rgb565(bands))
        # The capacities match castkit_display.h's static_asserts.
        for size, capacity in (
            ((480, 320), 160000),
            ((800, 480), 400000),
            ((1024, 1024), 1092264),
            ((1, 1), 160000),
        ):
            self.assertEqual(receiver_encoded_capacity(*size), capacity)

    def test_wrong_dimensions_fail_before_transmission(self):
        source = io.BytesIO()
        Image.new("RGB", (320, 480)).save(source, format="PNG")
        with self.assertRaises(ValueError):
            encode_frame(source.getvalue())
