"""Real Chromium coverage for touch routing and retained-event recovery."""

import asyncio
import contextlib
import io
import os
import tempfile
import time
import types
import unittest
from unittest.mock import AsyncMock, patch

from aiohttp import web
from codec import presto_frame_pixels
from interaction import Target
from PIL import Image
from playwright.async_api import Error as BrowserError
from playwright.async_api import async_playwright
from presto_transport import PrestoTransport
from preview import PreviewServer
from worker import (
    PAGE_STATE_SCRIPT,
    TARGETS_SCRIPT,
    DisplaySession,
    WorkerStalledError,
    create_browser_context,
    guard_navigation,
    is_navigation_error,
    serve,
)


class WedgedPage:
    """A kiosk page whose renderer stops answering once a capture stalls.

    `is_closing` says whether `close()` still finishes. When it does not, the page
    stays open, and its ready-selector query never resolves either.
    """

    def __init__(self, is_closing, close_error=None):
        self.url = "about:blank"
        self.is_closing = is_closing
        self.close_error = close_error
        self.is_page_closed = False
        self.close_started = AsyncMock()

    async def goto(self, url, **options):
        self.url = url
        return types.SimpleNamespace(ok=True)

    def is_closed(self):
        return self.is_page_closed

    async def close(self):
        await self.close_started()
        if self.close_error is not None:
            raise self.close_error
        if not self.is_closing:
            await asyncio.Event().wait()
        self.is_page_closed = True

    def locator(self, selector):
        async def count():
            await asyncio.Event().wait()

        return types.SimpleNamespace(count=count, wait_for=AsyncMock())


class LoadingPage:
    """A kiosk page whose navigation succeeds or fails, and which closes on request."""

    def __init__(self, is_loading):
        self.url = "about:blank"
        self.is_loading = is_loading
        self.is_page_closed = False

    async def goto(self, url, **options):
        self.url = url
        return types.SimpleNamespace(ok=self.is_loading)

    def is_closed(self):
        return self.is_page_closed

    async def close(self):
        self.is_page_closed = True

    def locator(self, selector):
        return types.SimpleNamespace(count=AsyncMock(return_value=1), wait_for=AsyncMock())


class BrowserTouchTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.playwright = await async_playwright().start()
        executable = os.environ.get("CASTKIT_TEST_CHROMIUM")
        self.browser = await self.playwright.chromium.launch(
            **({"executable_path": executable} if executable else {}),
            args=["--no-sandbox", "--disable-dev-shm-usage"],
        )
        self.context = await self.browser.new_context(
            viewport={"width": 480, "height": 320}, has_touch=True
        )
        self.page = await self.context.new_page()
        await self.page.set_content("""<meta name="viewport" content="width=device-width,initial-scale=1">
          <button data-castkit-target="slot:one" style="width:200px;height:40px;touch-action:manipulation"
           onclick="this.textContent='Disc details';this.dataset.castkitTarget='removed:one:job-a'">Slot 1</button>""")
        self.session = DisplaySession(
            {},
            self.page,
            None,
            {},
            asyncio.Event(),
            PreviewServer("castkit-remote-display-test", 10),
        )
        self.session.cdp = await self.context.new_cdp_session(self.page)
        self.session.guard.remember(42, [Target("slot:one", 8, 8, 200, 40)])
        self.task = asyncio.create_task(self.session.input_loop())

    async def asyncTearDown(self):
        self.task.cancel()
        await asyncio.gather(self.task, return_exceptions=True)
        await self.browser.close()
        await self.playwright.stop()

    async def test_navigation_invalidates_old_frame_targets_without_resetting_touch_sequence(self):
        self.session.contact = {"is_native_active": True}
        self.session.last_sequence = 70
        self.page.on("framenavigated", self.session.document_changed)
        await self.page.goto("data:text/html,<h1>New document</h1>")
        self.assertEqual(self.session.document_revision, 1)
        self.assertEqual(self.session.guard.frames, {})
        self.assertEqual(self.session.last_sequence, 70)
        self.assertTrue(self.session.is_reset_required)
        self.assertTrue(self.session.force_frame.is_set())
        self.assertTrue(is_navigation_error(BrowserError("Execution context was destroyed")))
        self.assertFalse(
            is_navigation_error(BrowserError("Target page, context or browser has been closed"))
        )
        self.assertFalse(is_navigation_error(TimeoutError()))

    async def test_presto_fast_capture_preserves_square_viewport_and_ack_guard(self):
        await self.task_cancel_for_capture_test()
        await self.page.set_viewport_size({"width": 480, "height": 480})
        transport = PrestoTransport({"mac": "020000000001"}, "a" * 32)
        session = DisplaySession(
            {"viewport": {"width": 480, "height": 480}, "max_fps": 8, "heartbeat_seconds": 2},
            self.page,
            transport,
            {},
            asyncio.Event(),
            PreviewServer("test", 8),
        )

        async def acknowledge(frame_id, touch_id, payload, is_motion=False):
            self.assertEqual(payload, presto_frame_pixels(session.preview.latest_png))
            self.assertNotIn(frame_id, session.guard.frames)
            session.stop.set()
            return ["frame", str(frame_id), str(touch_id), "0", "0", "10", "10"]

        transport.send_frame = acknowledge
        await asyncio.wait_for(session.run(1, None), timeout=3)
        self.assertEqual(Image.open(io.BytesIO(session.preview.latest_png)).size, (480, 480))
        self.assertIn(session.frame_id, session.guard.frames)
        self.assertIsNotNone(transport.capture_ms)

    async def test_unchanged_drag_skips_extra_acks_but_keeps_change_release_and_heartbeat(self):
        await self.task_cancel_for_capture_test()
        await self.page.set_viewport_size({"width": 480, "height": 480})
        transport = PrestoTransport({"mac": "020000000001"}, "a" * 32)
        session = DisplaySession(
            {"viewport": {"width": 480, "height": 480}, "max_fps": 20, "heartbeat_seconds": 1},
            self.page,
            transport,
            {},
            asyncio.Event(),
            PreviewServer("test", 20),
        )
        acknowledgements = []
        session.contact = {"is_native_active": False}
        captured = 0
        real_capture = self.page.context.new_cdp_session
        cdp = await real_capture(self.page)
        real_send = cdp.send

        async def capture(method, parameters):
            nonlocal captured
            if method == "Page.captureScreenshot":
                captured += 1
                # Both samples are visually unchanged, but a real drag repaint
                # must still reach the board while contact is held.
                if captured in (2, 3):
                    session.processed_touch = captured
                    session.force_frame.set()
                if captured == 4:
                    await self.page.evaluate("document.body.style.background = 'red'")
                if captured == 5:
                    session.contact = None
                    session.processed_touch = 3
                    session.config["heartbeat_seconds"] = 0.1
                    session.force_frame.set()
            return await real_send(method, parameters)

        cdp.send = capture

        async def acknowledge(frame_id, touch_id, payload, is_motion=False):
            acknowledgements.append((captured, touch_id))
            if len(acknowledgements) == 4:
                session.stop.set()
            return ["frame", str(frame_id), str(touch_id), "0", "0", "10", "10"]

        transport.send_frame = acknowledge
        with patch.object(self.context, "new_cdp_session", return_value=cdp):
            await asyncio.wait_for(session.run(1, None), timeout=3)
        self.assertEqual(acknowledgements[:3], [(1, 0), (4, 3), (5, 3)])
        self.assertEqual(acknowledgements[3][1], 3)
        self.assertGreater(acknowledgements[3][0], 5)

    async def test_dead_browser_exits_worker_instead_of_retrying_a_dead_context(self):
        await self.task_cancel_for_capture_test()
        transport = types.SimpleNamespace(
            start=AsyncMock(),
            stop=AsyncMock(),
            connect=AsyncMock(),
            disconnect=AsyncMock(),
            build_marker="test-firmware",
        )
        manifest = types.SimpleNamespace(
            ok=True, url="https://panel.example/manifest", json=AsyncMock()
        )
        browser_api = types.SimpleNamespace(
            chromium=types.SimpleNamespace(launch=AsyncMock(return_value=self.browser))
        )

        @contextlib.asynccontextmanager
        async def browser_manager():
            yield browser_api

        async def crash(session, event_key, loading_frame):
            await self.browser.close()
            raise RuntimeError("browser process stopped")

        with tempfile.NamedTemporaryFile(mode="w", suffix=".yaml") as credentials:
            credentials.write("api_encryption_key: test-key\n")
            credentials.flush()
            config = {
                "transport": "esphome-presto",
                "mac": "020000000001",
                "host": "127.0.0.1",
                "secrets_path": credentials.name,
                "manifest_url": manifest.url,
            }
            parsed = {
                "url": "https://panel.example/display",
                "ready_selector": None,
                "cache_url": None,
                "max_fps": 8,
            }
            with (
                patch("worker.async_playwright", browser_manager),
                patch("worker.create_browser_context", AsyncMock(return_value=self.context)),
                patch.object(self.context.request, "get", AsyncMock(return_value=manifest)),
                patch("worker.parse_manifest", return_value=parsed),
                patch.object(self.context, "new_page", AsyncMock(return_value=self.page)),
                patch.object(self.page, "goto", AsyncMock(return_value=manifest)),
                patch("worker.ESPHomePrestoTransport", return_value=transport),
                patch.object(DisplaySession, "run", crash),
                self.assertRaisesRegex(RuntimeError, "browser process stopped"),
            ):
                await asyncio.wait_for(serve(config), timeout=3)
        transport.connect.assert_awaited_once()
        transport.disconnect.assert_awaited_once()
        transport.stop.assert_awaited_once()

    async def serve_after_capture_stall(
        self, new_page, run=None, expected_error=WorkerStalledError, timeout=5, guard=None
    ):
        """Run serve() until it exits, starting with one stalled capture session.

        By default every session ends with the stall the worker logs in production,
        so the test exercises only the recovery path that follows it.
        """
        await self.task_cancel_for_capture_test()
        transport = types.SimpleNamespace(
            start=AsyncMock(),
            stop=AsyncMock(),
            connect=AsyncMock(),
            disconnect=AsyncMock(),
            build_marker="test-firmware",
        )
        manifest = types.SimpleNamespace(
            ok=True, url="https://panel.example/manifest", json=AsyncMock()
        )
        browser_api = types.SimpleNamespace(
            chromium=types.SimpleNamespace(launch=AsyncMock(return_value=self.browser))
        )

        @contextlib.asynccontextmanager
        async def browser_manager():
            yield browser_api

        async def stall(session, event_key, loading_frame):
            raise TimeoutError("Browser capture stalled")

        run = run or stall

        with tempfile.NamedTemporaryFile(mode="w", suffix=".yaml") as credentials:
            credentials.write("api_encryption_key: test-key\n")
            credentials.flush()
            config = {
                "transport": "esphome-presto",
                "mac": "020000000001",
                "host": "127.0.0.1",
                "secrets_path": credentials.name,
                "manifest_url": manifest.url,
            }
            parsed = {
                "url": "https://panel.example/display",
                "ready_selector": "[data-castkit-ready]",
                "cache_url": None,
                "max_fps": 8,
            }
            with (
                patch("worker.async_playwright", browser_manager),
                patch("worker.create_browser_context", AsyncMock(return_value=self.context)),
                patch.object(self.context.request, "get", AsyncMock(return_value=manifest)),
                patch("worker.parse_manifest", return_value=parsed),
                patch.object(self.context, "new_page", new_page),
                patch("worker.guard_navigation", guard or AsyncMock()),
                patch("worker.ESPHomePrestoTransport", return_value=transport),
                patch.object(DisplaySession, "run", run),
                patch("worker.BROWSER_TIMEOUT_SECONDS", 0.05),
                patch("worker.RECOVERY_TIMEOUT_SECONDS", 0.2),
                self.assertRaises(expected_error),
            ):
                await asyncio.wait_for(serve(config), timeout=timeout)
        return transport

    async def test_page_that_does_not_close_after_a_stall_restarts_the_worker(self):
        # Seen in production: the stalled page would not close, so the next attempt
        # reused it and waited on its ready selector for two hours with the panel dark.
        page = WedgedPage(is_closing=False)
        transport = await self.serve_after_capture_stall(AsyncMock(return_value=page))
        page.close_started.assert_awaited_once()
        transport.connect.assert_awaited_once()
        transport.disconnect.assert_awaited_once()
        transport.stop.assert_awaited_once()

    async def test_recovery_step_that_never_finishes_restarts_the_worker(self):
        page = WedgedPage(is_closing=True)
        opened = asyncio.Event()

        async def new_page():
            if opened.is_set():
                await asyncio.Event().wait()
            opened.set()
            return page

        transport = await self.serve_after_capture_stall(new_page)
        page.close_started.assert_awaited_once()
        # The stalled reopen never reaches connect, but each attempt still disconnects.
        transport.connect.assert_awaited_once()
        self.assertEqual(transport.disconnect.await_count, 2)
        transport.stop.assert_awaited_once()

    async def test_replacement_pages_that_fail_to_load_are_closed_before_the_next_try(self):
        # After a stall, two replacement pages fail to load before a third succeeds.
        # Each failed replacement must be closed, so only the working page stays open.
        load_results = [True, False, False, True]
        pages = []

        async def new_page():
            pages.append(LoadingPage(load_results.pop(0)))
            return pages[-1]

        runs = []

        async def run(session, event_key, loading_frame):
            runs.append([page for page in pages if not page.is_closed()])
            if len(runs) == 1:
                raise TimeoutError("Browser capture stalled")
            await self.browser.close()
            raise RuntimeError("test finished")

        await self.serve_after_capture_stall(new_page, run, expected_error=RuntimeError, timeout=20)
        self.assertEqual(len(pages), 4)
        self.assertEqual(runs, [[pages[0]], [pages[3]]])
        self.assertTrue(all(page.is_closed() for page in pages[:3]))

    async def test_replacement_that_cannot_close_after_a_guard_failure_restarts_the_worker(self):
        # The navigation guard fails on the replacement page, and that page will not
        # close. Retrying would leave it open, so the worker exits instead.
        replacement = WedgedPage(is_closing=False)
        new_page = AsyncMock(side_effect=[LoadingPage(True), replacement])
        guard = AsyncMock(side_effect=[None, RuntimeError("guard failed")])
        runs = []

        async def run(session, event_key, loading_frame):
            runs.append(session)
            raise TimeoutError("Browser capture stalled")

        transport = await self.serve_after_capture_stall(new_page, run, guard=guard)
        self.assertEqual(len(runs), 1)
        replacement.close_started.assert_awaited_once()
        self.assertFalse(replacement.is_closed())
        transport.stop.assert_awaited_once()

    async def test_replacement_whose_close_fails_and_stays_open_restarts_the_worker(self):
        # The close raises a browser error instead of timing out, and the page is
        # still open. Treating that as closed would leave the page behind.
        replacement = WedgedPage(is_closing=False, close_error=BrowserError("close failed"))
        new_page = AsyncMock(side_effect=[LoadingPage(True), replacement])
        guard = AsyncMock(side_effect=[None, RuntimeError("guard failed")])
        runs = []

        async def run(session, event_key, loading_frame):
            runs.append(session)
            raise TimeoutError("Browser capture stalled")

        await self.serve_after_capture_stall(new_page, run, guard=guard)
        self.assertEqual(len(runs), 1)
        self.assertEqual(new_page.await_count, 2)
        self.assertFalse(replacement.is_closed())

    async def test_stalled_native_capture_times_out_and_releases_touch_session(self):
        await self.task_cancel_for_capture_test()
        transport = PrestoTransport({"mac": "020000000001"}, "a" * 32)
        session = DisplaySession(
            {"viewport": {"width": 480, "height": 480}, "max_fps": 8, "heartbeat_seconds": 2},
            self.page,
            transport,
            {},
            asyncio.Event(),
            PreviewServer("test", 8),
        )
        blocked = asyncio.Event()
        capture_started = asyncio.Event()
        cdp = AsyncMock()

        async def stalled_send(method, parameters):
            self.assertEqual(method, "Page.captureScreenshot")
            capture_started.set()
            await blocked.wait()

        cdp.send.side_effect = stalled_send
        # Only the screenshot is meant to stall. Read the real preflight outside
        # the artificial 50 ms deadline so runner latency cannot fail it first.
        page_state = await self.page.evaluate(PAGE_STATE_SCRIPT)
        targets = await self.page.evaluate(TARGETS_SCRIPT, session.target_options)
        with (
            patch.object(self.context, "new_cdp_session", return_value=cdp),
            patch.object(self.page, "evaluate", AsyncMock(side_effect=[page_state, targets])),
            patch("worker.BROWSER_TIMEOUT_SECONDS", 0.05),
            self.assertRaisesRegex(TimeoutError, "Browser capture stalled"),
        ):
            await asyncio.wait_for(session.run(1, None), timeout=1)
        self.assertTrue(capture_started.is_set())
        cdp.detach.assert_awaited_once()
        self.assertEqual(session.frames, 0)
        self.assertIsNone(session.contact)

    async def task_cancel_for_capture_test(self):
        self.task.cancel()
        await asyncio.gather(self.task, return_exceptions=True)

    async def start_capture_session(self, content, max_fps=20):
        """A Presto session over `content` that records each acknowledged frame."""
        await self.task_cancel_for_capture_test()
        await self.page.set_viewport_size({"width": 480, "height": 480})
        await self.page.set_content(content)
        transport = PrestoTransport({"mac": "020000000001"}, "a" * 32)
        session = DisplaySession(
            {"viewport": {"width": 480, "height": 480}, "max_fps": max_fps, "heartbeat_seconds": 2},
            self.page,
            transport,
            {},
            asyncio.Event(),
            PreviewServer("test", max_fps),
        )
        sent = []

        async def acknowledge(frame_id, touch_id, payload, is_motion=False):
            sent.append(payload)
            return ["frame", str(frame_id), str(touch_id), "0", "0", "10", "10"]

        transport.send_frame = acknowledge
        task = asyncio.create_task(session.run(1, None))
        self.addAsyncCleanup(self.stop_capture_session, session, task)
        await self.wait_until(lambda: sent)
        return session, sent

    async def stop_capture_session(self, session, task):
        session.stop.set()
        await asyncio.gather(task, return_exceptions=True)

    async def wait_until_captures_settle(self, session, quiet_seconds=0.3, timeout=5):
        async with asyncio.timeout(timeout):
            captures = -1
            while captures != session.captures:
                captures = session.captures
                await asyncio.sleep(quiet_seconds)

    async def wait_until(self, condition, timeout=3):
        async with asyncio.timeout(timeout):
            while not condition():
                await asyncio.sleep(0.01)

    # The once-a-second sample of an unchanged page has its own test below; here it
    # would count as a capture whenever it fell inside the wait.
    @patch("worker.IDLE_CAPTURE_SECONDS", 60)
    async def test_unchanged_page_is_not_recaptured_until_it_changes(self):
        session, sent = await self.start_capture_session("<p>Points</p>")
        # The document's own navigation event forces one more frame, late on a
        # loaded machine; start once no capture has come for a while.
        await self.wait_until_captures_settle(session)
        captures, sends = session.captures, len(sent)
        # Twenty cycles a second used to mean twenty captures and encodes a second.
        await asyncio.sleep(0.6)
        self.assertEqual(session.captures, captures)
        await self.page.evaluate("document.querySelector('p').textContent = 'Music'")
        await self.wait_until(lambda: len(sent) == sends + 1, timeout=1)
        self.assertEqual(session.captures, captures + 1)
        self.assertEqual(sent[-1], presto_frame_pixels(session.preview.latest_png))

    async def test_unchanged_page_is_still_sampled_for_changes_it_cannot_observe(self):
        session, _ = await self.start_capture_session("<p>Points</p>")
        with patch("worker.IDLE_CAPTURE_SECONDS", 0.2):
            await self.wait_until(lambda: session.captures >= 3, timeout=1.5)

    async def test_live_media_keeps_the_full_capture_rate(self):
        session, _ = await self.start_capture_session("<canvas width=10 height=10></canvas>")
        await asyncio.sleep(0.6)
        self.assertGreater(session.captures, 4)

    async def test_loading_state_is_held_and_the_finished_view_is_sent_next(self):
        session, sent = await self.start_capture_session(
            '<main data-castkit-ready="true"><p>Points</p></main>'
        )
        await asyncio.sleep(0.2)
        points, sends, captures = sent[-1], len(sent), session.captures
        await self.page.evaluate("""() => {
            const main = document.querySelector('main');
            main.dataset.castkitReady = 'false';
            main.classList.add('platform-loading');
            main.querySelector('p').textContent = 'Loading view';
        }""")
        await asyncio.sleep(0.5)
        self.assertEqual(sent[sends - 1 :], [points])
        self.assertEqual(session.captures, captures)
        await self.page.evaluate("""() => {
            const main = document.querySelector('main');
            main.classList.remove('platform-loading');
            main.querySelector('p').textContent = 'Music';
            main.dataset.castkitReady = 'true';
        }""")
        await self.wait_until(lambda: len(sent) == sends + 1, timeout=1)
        self.assertEqual(session.captures, captures + 1)
        self.assertNotEqual(sent[-1], points)
        self.assertEqual(sent[-1], presto_frame_pixels(session.preview.latest_png))

    async def test_the_finished_view_is_sent_without_waiting_out_the_cycle(self):
        # Two cycles a second: a held page that waited for the next cycle would
        # send the finished view up to half a second after it settled.
        session, sent = await self.start_capture_session(
            '<main data-castkit-ready="true"><p>Points</p></main>', max_fps=2
        )
        await asyncio.sleep(0.6)
        sends = len(sent)
        await self.page.evaluate("""() => {
            const main = document.querySelector('main');
            main.dataset.castkitReady = 'false';
            main.querySelector('p').textContent = 'Opening Music';
        }""")
        await self.wait_until(lambda: session.held_since is not None, timeout=1)
        await self.page.evaluate("""() => {
            const main = document.querySelector('main');
            main.querySelector('p').textContent = 'Music';
            main.dataset.castkitReady = 'true';
        }""")
        settled_at = asyncio.get_running_loop().time()
        await self.wait_until(lambda: len(sent) == sends + 1, timeout=1)
        self.assertLess(asyncio.get_running_loop().time() - settled_at, 0.25)

    async def test_a_view_that_never_settles_is_sent_after_the_hold_limit(self):
        _, sent = await self.start_capture_session(
            '<main data-castkit-ready="true"><p>Points</p></main>'
        )
        await asyncio.sleep(0.2)
        sends = len(sent)
        with patch("worker.SETTLE_HOLD_SECONDS", 0.3):
            await self.page.evaluate("""() => {
                const main = document.querySelector('main');
                main.dataset.castkitReady = 'false';
                main.querySelector('p').textContent = 'Opening Music';
            }""")
            await asyncio.sleep(0.2)
            self.assertEqual(len(sent), sends)
            await self.wait_until(lambda: len(sent) == sends + 1, timeout=1)

    async def test_navigation_guard_blocks_only_top_level_documents_from_other_origins(self):
        async def page(request):
            return web.Response(text="<p>Kiosk</p>", content_type="text/html")

        async def pixel(request):
            return web.Response(body=b"GIF89a", content_type="image/gif")

        runners, origins = [], []
        for _ in range(2):
            application = web.Application()
            application.add_routes([web.get("/", page), web.get("/pixel.gif", pixel)])
            runner = web.AppRunner(application)
            await runner.setup()
            site = web.TCPSite(runner, "127.0.0.1", 0)
            await site.start()
            runners.append(runner)
            origins.append(f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}")
        try:
            kiosk, other = origins
            page_under_test = await self.context.new_page()
            cdp = await guard_navigation(page_under_test, ("http", kiosk.removeprefix("http://")))
            paused = []
            cdp.on("Fetch.requestPaused", lambda event: paused.append(event["request"]["url"]))
            await page_under_test.goto(kiosk + "/")
            await page_under_test.evaluate(
                """other => new Promise(resolve => {
                    const image = new Image();
                    image.onload = image.onerror = resolve;
                    image.src = other + '/pixel.gif';
                    const frame = document.createElement('iframe');
                    frame.src = other + '/';
                    frame.onload = resolve;
                    document.body.append(image, frame);
                })""",
                other,
            )
            await self.wait_until(lambda: len(page_under_test.frames) == 2)
            await self.wait_until(lambda: page_under_test.frames[1].url == other + "/")
            with contextlib.suppress(BrowserError):
                await page_under_test.goto(other + "/", timeout=2000)
            self.assertEqual(page_under_test.url, kiosk + "/")
            # Documents only: the image from the other origin was never paused.
            self.assertEqual(sorted(paused), sorted([kiosk + "/", other + "/", other + "/"]))
            await page_under_test.close()
        finally:
            for runner in runners:
                await runner.cleanup()

    async def test_presto_palette_capture_reuses_pixels_and_preserves_artwork_colors(self):
        await self.task_cancel_for_capture_test()
        await self.page.set_viewport_size({"width": 480, "height": 480})
        await self.page.set_content("""<div data-castkit-target="now-playing-artwork"
          style="position:absolute;left:100px;top:100px;width:200px;height:200px;background:red"></div>""")
        transport = PrestoTransport({"mac": "020000000001"}, "a" * 32)
        transport.set_ambient_light(
            {"isOn": True, "brightness": 5, "mode": "album-glow", "demo": False}
        )
        session = DisplaySession(
            {"viewport": {"width": 480, "height": 480}, "max_fps": 8, "heartbeat_seconds": 2},
            self.page,
            transport,
            {},
            asyncio.Event(),
            PreviewServer("test", 8),
        )

        async def acknowledge(frame_id, touch_id, payload, is_motion=False):
            self.assertEqual(payload, presto_frame_pixels(session.preview.latest_png))
            self.assertEqual(transport.ambient_palette, [[255, 0, 0]] * 7)
            self.assertNotIn(frame_id, session.guard.frames)
            session.stop.set()
            return ["frame", str(frame_id), str(touch_id), "0", "0", "10", "10"]

        transport.send_frame = acknowledge
        await asyncio.wait_for(session.run(1, None), timeout=3)
        self.assertIn(session.frame_id, session.guard.frames)

    async def test_saved_session_survives_context_recreation(self):
        state = {
            "cookies": [
                {
                    "name": "castkit-session",
                    "value": "read-only-fixture",
                    "domain": "panel.example",
                    "path": "/",
                    "expires": -1,
                    "httpOnly": True,
                    "secure": True,
                    "sameSite": "Strict",
                }
            ],
            "origins": [],
        }
        for _ in range(2):
            context = await create_browser_context(self.browser, {"browser_storage_state": state})
            cookies = await context.cookies("https://panel.example/d/example")
            self.assertEqual(cookies[0]["value"], "read-only-fixture")
            self.assertTrue(cookies[0]["httpOnly"])
            page = await context.new_page()
            await page.route(
                "https://panel.example/**",
                lambda route: route.fulfill(
                    status=200, content_type="text/html", body="<p>Private panel</p>"
                ),
            )
            await page.goto("https://panel.example/d/example")
            self.assertEqual(await page.evaluate("document.cookie"), "")
            await context.close()
        context = await create_browser_context(self.browser, {})
        self.assertEqual(await context.cookies(), [])
        await context.close()

    async def test_prepared_hidden_compositions_never_advertise_touch_targets(self):
        await self.page.set_content("""<main>
            <button data-castkit-target="active">Active</button>
            <div inert><button data-castkit-target="standby">Standby</button></div>
            <div aria-hidden="true"><button data-castkit-target="hidden">Hidden</button></div>
            </main>""")
        targets = await self.page.evaluate(
            TARGETS_SCRIPT, {"attribute": "data-castkit-target", "width": 480, "height": 320}
        )
        self.assertEqual([target["identity"] for target in targets], ["active"])

    async def test_square_panel_keeps_bottom_touch_targets_and_reboot_resets_sequence(self):
        context = await create_browser_context(
            self.browser, {"viewport": {"width": 480, "height": 480}}
        )
        page = await context.new_page()
        await page.set_content("""<meta name="viewport" content="width=device-width,initial-scale=1">
            <button data-castkit-target="bottom" style="position:absolute;left:20px;top:420px;width:80px;height:40px">Bottom</button>""")
        targets = await page.evaluate(
            TARGETS_SCRIPT, {"attribute": "data-castkit-target", "width": 480, "height": 480}
        )
        self.assertEqual(targets[0]["identity"], "bottom")
        self.assertEqual(targets[0]["y"], 420)
        self.session.last_sequence = 100
        from aioesphomeapi import TextSensorState

        self.session.event_key = 1
        self.session.queued_touch = ["touch", "101", "1", "30", "25", "0", "42", "0"]
        self.session.touches.put_nowait(["touch", "102", "2", "30", "25", "0", "42", "0"])
        self.session.state_changed(TextSensorState(key=1, state="error,device-restarted"))
        self.assertEqual(self.session.last_sequence, 0)
        self.assertTrue(self.session.is_reset_required)
        self.assertEqual(self.session.guard.frames, {})
        self.assertTrue(self.session.touches.empty())
        self.assertIsNone(self.session.queued_touch)
        await context.close()

    async def event(self, sequence, phase, frame=42):
        await self.session.touches.put(
            ["touch", str(sequence), str(phase), "30", "25", "0", str(frame), "0"]
        )
        async with asyncio.timeout(3):
            while self.session.processed_touch != sequence:
                if self.task.done():
                    self.task.result()
                await asyncio.sleep(0.01)

    async def test_burst_motion_keeps_down_release_and_reversal_without_replaying_every_sample(
        self,
    ):
        await self.task_cancel_for_capture_test()

        # A frame transfer may hold up replay while many finger samples arrive.
        def event(sequence, phase, x):
            return ["touch", str(sequence), str(phase), str(x), "25", "0", "42", "0"]

        self.session.contact = {"x": 30, "y": 25}
        for item in [
            event(1, 0, 30),
            *[event(x, 1, x) for x in range(32, 101, 2)],
            *[event(201 - x, 1, x) for x in range(98, 29, -2)],
            event(172, 2, 30),
        ]:
            await self.session.touches.put(item)
        replay = []
        for _ in range(4):
            item = await self.session.next_touch()
            replay.append(item)
            # input_loop updates the contact after replaying each retained point.
            self.session.contact = {"x": int(item[3]), "y": int(item[4])}
        self.assertEqual(
            [(int(item[2]), int(item[3])) for item in replay], [(0, 30), (1, 100), (1, 30), (2, 30)]
        )
        self.assertTrue(self.session.touches.empty())
        self.assertIsNone(self.session.queued_touch)

    async def test_vertical_swipe_crosses_controls_without_clicking(self):
        await self.page.set_content("""<div class="stage" data-castkit-target="view-gesture:ambient"
          style="position:absolute;inset:0;touch-action:none">
          <button data-castkit-target="button" style="width:100px;height:40px"
          onclick="window.wasClicked=true">Tap</button></div>""")
        await self.page.evaluate("""() => {
          window.gestures = [];
          const stage = document.querySelector('.stage');
          ['pointerdown','pointermove','pointerup'].forEach(type => stage.addEventListener(type,
            event => window.gestures.push([type,event.clientY])));
        }""")
        self.session.guard.remember(
            50, [Target("view-gesture:ambient", 0, 0, 480, 320), Target("button", 0, 0, 100, 40)]
        )
        for sequence, phase, y in [(1, 0, 25), (2, 1, 45), (3, 1, 100), (4, 1, 150), (5, 2, 0)]:
            await self.session.touches.put(
                [
                    "touch",
                    str(sequence),
                    str(phase),
                    "0" if phase == 2 else "30",
                    str(y),
                    "0",
                    "50",
                    "0",
                ]
            )
            async with asyncio.timeout(3):
                while self.session.processed_touch != sequence:
                    if self.task.done():
                        self.task.result()
                    await asyncio.sleep(0.01)
        self.assertIsNone(await self.page.evaluate("window.wasClicked"))
        self.assertEqual((await self.page.evaluate("window.gestures"))[-1], ["pointerup", 150])

    async def test_horizontal_artwork_drag_reaches_control_without_becoming_view_swipe(self):
        await self.page.set_content("""<div class="stage" data-castkit-target="view-gesture:now-playing"
          style="position:absolute;inset:0;touch-action:none">
          <button data-castkit-target="now-playing-artwork"
          style="position:absolute;left:100px;top:20px;width:250px;height:250px;touch-action:none">Art</button></div>""")
        await self.page.evaluate("""() => {
          window.actions = [];
          const artwork = document.querySelector('button');
          let start;
          artwork.onpointerdown = event => {
            start = event.clientX;
            artwork.setPointerCapture(event.pointerId);
          };
          artwork.onpointerup = event => window.actions.push(
            event.clientX - start < -80 ? 'next' : 'pause');
          document.querySelector('.stage').onpointerdown = event => {
            if (event.target.className === 'stage') window.actions.push('view-swipe');
          };
        }""")
        self.session.guard.remember(
            50,
            [
                Target("view-gesture:now-playing", 0, 0, 480, 320),
                Target("now-playing-artwork", 100, 20, 250, 250),
            ],
        )
        for sequence, phase, x in [(1, 0, 300), (2, 1, 270), (3, 1, 230), (4, 1, 30), (5, 2, 0)]:
            await self.session.touches.put(
                ["touch", str(sequence), str(phase), str(x), "100", "0", "50", "0"]
            )
            async with asyncio.timeout(3):
                while self.session.processed_touch != sequence:
                    if self.task.done():
                        self.task.result()
                    await asyncio.sleep(0.01)
        self.assertEqual(await self.page.evaluate("window.actions"), ["next"])

    async def test_slider_drags_keep_capture_without_becoming_navigation(self):
        for index, identity in enumerate(["now-playing-seek", "now-playing-volume"]):
            with self.subTest(identity=identity):
                await self.page.set_content(f"""<div class="stage" data-view="now-playing"
                    style="position:absolute;inset:0;touch-action:none">
                    <div role="slider" data-castkit-target="{identity}"
                    style="position:absolute;left:100px;top:150px;width:200px;height:40px;touch-action:none"></div>
                    </div>""")
                await self.page.evaluate("""() => {
                    window.actions = [];
                    const slider = document.querySelector('[role="slider"]');
                    slider.onpointerdown = event => slider.setPointerCapture(event.pointerId);
                    slider.onpointerup = event => window.actions.push(['release', event.clientX, event.clientY]);
                    slider.onpointercancel = () => window.actions.push(['cancel']);
                    document.querySelector('.stage').onpointerdown = event => {
                        if (event.target.className === 'stage') window.actions.push(['view-swipe']);
                    };
                }""")
                self.session.guard.remember(
                    50,
                    [
                        Target("view-gesture:now-playing", 0, 0, 480, 320),
                        Target(identity, 100, 150, 200, 40),
                    ],
                )
                for offset, phase, x, y in [
                    (1, 0, 150, 170),
                    (2, 1, 230, 170),
                    (3, 1, 420, 100),
                    (4, 2, 0, 0),
                ]:
                    sequence = index * 10 + offset
                    await self.session.touches.put(
                        ["touch", str(sequence), str(phase), str(x), str(y), "0", "50", "0"]
                    )
                    async with asyncio.timeout(3):
                        while self.session.processed_touch != sequence:
                            if self.task.done():
                                self.task.result()
                            await asyncio.sleep(0.01)
                self.assertEqual(
                    await self.page.evaluate("window.actions"), [["release", 420, 100]]
                )

    async def test_bottom_edge_pull_crosses_volume_without_activating_it(self):
        await self.page.set_content("""<div class="stage" data-view="now-playing"
            style="position:absolute;inset:0;touch-action:none">
            <input type="range" data-castkit-target="now-playing-volume"
            style="position:absolute;left:80px;top:220px;width:300px;height:40px;touch-action:none">
            <button data-castkit-target="navigation-edge:bottom"
            style="position:absolute;left:32px;right:32px;bottom:0;height:24px;touch-action:none"></button>
            </div>""")
        await self.page.evaluate("""() => {
            window.actions = [];
            const edge = document.querySelector('button');
            edge.onpointerdown = event => edge.setPointerCapture(event.pointerId);
            edge.onpointerup = () => window.actions.push('time');
            document.querySelector('input').oninput = () => window.actions.push('volume');
        }""")
        self.session.guard.remember(
            50,
            [
                Target("view-gesture:now-playing", 0, 0, 480, 320),
                Target("now-playing-volume", 80, 220, 300, 40),
                Target("navigation-edge:bottom", 32, 296, 416, 24),
            ],
        )
        for sequence, phase, y in [(1, 0, 310), (2, 1, 250), (3, 1, 150), (4, 2, 0)]:
            await self.session.touches.put(
                ["touch", str(sequence), str(phase), "200", str(y), "0", "50", "0"]
            )
            async with asyncio.timeout(3):
                while self.session.processed_touch != sequence:
                    if self.task.done():
                        self.task.result()
                    await asyncio.sleep(0.01)
        self.assertEqual(await self.page.evaluate("window.actions"), ["time"])

    async def test_scroll_region_keeps_drag_capture_in_root_and_same_origin_composition(self):
        content = """<section data-castkit-target="scroll:tasks" data-castkit-scroll="true"
            style="position:absolute;left:20px;top:80px;width:400px;height:160px;overflow:auto;touch-action:none">
            <div style="height:1200px">Daily tasks</div></section>"""
        for index, is_composed in enumerate([False, True]):
            with self.subTest(is_composed=is_composed):
                await self.page.set_content("""<div class="stage" data-castkit-target="view-gesture:points"
                    style="position:absolute;inset:0;touch-action:none"></div>""")
                await self.page.evaluate(
                    """({content,isComposed}) => {
                        const stage = document.querySelector('.stage');
                        window.gestures = 0;
                        stage.onpointerdown = () => window.gestures++;
                        if (isComposed) {
                            const frame = document.createElement('iframe');
                            frame.style.cssText = 'position:absolute;inset:0;width:480px;height:320px;border:0';
                            stage.append(frame);
                            frame.contentDocument.body.innerHTML = content;
                        } else stage.innerHTML = content;
                    }""",
                    {"content": content, "isComposed": is_composed},
                )
                await self.page.evaluate("""() => {
                    const documentWithList = document.querySelector('iframe')?.contentDocument ?? document;
                    const list = documentWithList.querySelector('section');
                    let contact;
                    list.onpointerdown = event => {
                        event.stopPropagation();
                        contact = {y:event.clientY,top:list.scrollTop};
                        list.setPointerCapture(event.pointerId);
                    };
                    list.onpointermove = event => {
                        event.stopPropagation();
                        if (contact) list.scrollTop = contact.top + contact.y - event.clientY;
                    };
                    list.onpointerup = event => {event.stopPropagation();contact=undefined;};
                }""")
                targets = await self.page.evaluate(
                    TARGETS_SCRIPT,
                    {"attribute": "data-castkit-target", "width": 480, "height": 320},
                )
                self.session.guard.remember(
                    70 + index,
                    [
                        Target(**{key: value for key, value in target.items() if key != "loading"})
                        for target in targets
                    ],
                )
                for offset, (phase, y) in enumerate([(0, 220), (1, 190), (1, 30), (2, 0)]):
                    sequence = index * 4 + offset + 1
                    await self.session.touches.put(
                        [
                            "touch",
                            str(sequence),
                            str(phase),
                            "0" if phase == 2 else "100",
                            str(y),
                            "0",
                            str(70 + index),
                            "0",
                        ]
                    )
                    async with asyncio.timeout(3):
                        while self.session.processed_touch != sequence:
                            if self.task.done():
                                self.task.result()
                            await asyncio.sleep(0.01)
                self.assertGreater(
                    await self.page.evaluate("""() =>
                    (document.querySelector('iframe')?.contentDocument ?? document).querySelector('section').scrollTop"""),
                    150,
                )
                self.assertEqual(await self.page.evaluate("window.gestures"), 0)

    async def test_all_shell_edges_keep_native_capture_outside_their_acknowledged_strip(self):
        edges = [
            ("left", 0, 0, 32, 320, 10, 80, 100, 80),
            ("right", 448, 0, 32, 320, 470, 80, 380, 80),
            ("top", 32, 0, 416, 24, 240, 10, 240, 100),
            ("bottom", 32, 296, 416, 24, 240, 310, 240, 220),
        ]
        for index, (edge, left, top, width, height, start_x, start_y, end_x, end_y) in enumerate(
            edges
        ):
            with self.subTest(edge=edge):
                await self.page.set_content(f"""<div class="stage" data-view="external-view:0"
                  style="position:absolute;inset:0;touch-action:none">
                  <iframe src="about:blank" style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
                  <button data-castkit-target="navigation-edge:{edge}"
                  style="position:absolute;left:{left}px;top:{top}px;width:{width}px;height:{height}px;touch-action:none">Edge</button></div>""")
                await self.page.evaluate("""() => {
                  window.actions = [];
                  const edge = document.querySelector('button');
                  edge.onpointerdown = event => {
                    event.stopPropagation();
                    edge.setPointerCapture(event.pointerId);
                  };
                  edge.onpointermove = event => event.stopPropagation();
                  edge.onpointerup = event => {
                    event.stopPropagation();
                    window.actions.push(['release', event.clientX, event.clientY]);
                  };
                  edge.onpointercancel = () => window.actions.push(['cancel']);
                  document.querySelector('.stage').onpointerdown = () => window.actions.push(['stage']);
                }""")
                targets = await self.page.evaluate(
                    TARGETS_SCRIPT,
                    {"attribute": "data-castkit-target", "width": 480, "height": 320},
                )
                self.session.guard.remember(
                    60 + index,
                    [
                        Target(**{key: value for key, value in target.items() if key != "loading"})
                        for target in targets
                    ],
                )
                steps = [
                    (0, start_x, start_y),
                    (1, start_x + (end_x - start_x) // 3, start_y + (end_y - start_y) // 3),
                    (1, end_x, end_y),
                    (2, 0, 0),
                ]
                for offset, (phase, x, y) in enumerate(steps):
                    sequence = index * 4 + offset + 1
                    await self.session.touches.put(
                        [
                            "touch",
                            str(sequence),
                            str(phase),
                            str(x),
                            str(y),
                            "0",
                            str(60 + index),
                            "0",
                        ]
                    )
                    async with asyncio.timeout(3):
                        while self.session.processed_touch != sequence:
                            if self.task.done():
                                self.task.result()
                            await asyncio.sleep(0.01)
                self.assertEqual(
                    await self.page.evaluate("window.actions"), [["release", end_x, end_y]]
                )

    async def test_cancelled_control_contact_does_not_cancel_native_touch_twice(self):
        await self.event(1, 0)
        await self.session.touches.put(["touch", "2", "1", "30", "55", "0", "42", "0"])
        async with asyncio.timeout(3):
            while self.session.processed_touch != 2:
                if self.task.done():
                    self.task.result()
                await asyncio.sleep(0.01)
        await self.event(3, 2)
        self.assertEqual(await self.page.locator("button").inner_text(), "Slot 1")
        await self.event(4, 0)
        await self.event(5, 2)
        self.assertEqual(await self.page.locator("button").inner_text(), "Disc details")

    async def test_retained_release_does_not_break_the_next_tap(self):
        await self.event(100, 2)
        await self.event(101, 0)
        await self.event(102, 2)
        self.assertEqual(await self.page.locator("button").inner_text(), "Disc details")

    async def test_old_frame_cannot_activate_new_control_at_same_position(self):
        await self.event(1, 0)
        await self.event(2, 2)
        await self.page.locator("button").evaluate(
            "element => element.onclick = () => element.textContent = 'REMOVED'"
        )
        await self.event(3, 0)
        await self.event(4, 2)
        self.assertEqual(await self.page.locator("button").inner_text(), "Disc details")

    async def test_disabled_or_changed_control_during_contact_cancels_click(self):
        await self.event(1, 0)
        await self.page.locator("button").evaluate(
            "element => element.dataset.castkitTarget = 'slot:replacement'"
        )
        await self.event(2, 2)
        self.assertEqual(await self.page.locator("button").inner_text(), "Slot 1")
        await self.page.locator("button").evaluate(
            "element => { element.dataset.castkitTarget = 'slot:one'; element.disabled = true }"
        )
        await self.event(3, 0)
        await self.event(4, 2)
        self.assertEqual(await self.page.locator("button").inner_text(), "Slot 1")

    async def test_external_view_frame_receives_a_guarded_touch(self):
        await self.page.set_content("""
          <iframe data-castkit-target="external-view:Disc App"
           style="position:absolute;inset:0;width:100%;height:100%;border:0"
           srcdoc="<button onclick=&quot;this.textContent='Opened'&quot; style=&quot;width:200px;height:40px&quot;>Disc App</button>"></iframe>""")
        frame = self.page.frames[1]
        self.session.guard.remember(
            43,
            [Target("external-view:Disc App", 0, 0, 480, 320)],
        )

        await self.event(1, 0, frame=43)
        await self.event(2, 2, frame=43)

        self.assertEqual(await frame.locator("button").inner_text(), "Opened")

    async def test_cache_frame_is_acknowledged_but_never_becomes_a_touch_target(self):
        self.session.client = AsyncMock()
        self.session.services = {"frame_chunk": object()}

        async def acknowledge(service, values):
            if values["final_chunk"]:
                self.session.pending[values["frame_id"]].set_result(
                    ["frame", str(values["frame_id"])]
                )

        self.session.client.execute_service.side_effect = acknowledge
        await self.session.send_frame(b"cached skeleton", 0, [], format_id=3)
        self.assertIsNone(self.session.guard.match(self.session.frame_id, 30, 25, "slot:one"))
        self.assertFalse(self.session.pending)


SWIPE_PATHS_PAGE = """<meta name="viewport" content="width=device-width,initial-scale=1">
<div class="stage" data-view="now-playing"
  style="position:absolute;inset:0;touch-action:none">
  <button data-castkit-target="now-playing-artwork"
    style="position:absolute;left:140px;top:60px;width:200px;height:200px;touch-action:none">Art</button>
  <div role="slider" data-castkit-target="now-playing-seek"
    style="position:absolute;left:40px;top:290px;width:400px;height:30px;touch-action:none"></div>
  <section data-castkit-target="scroll:list" data-castkit-scroll="true"
    style="position:absolute;left:40px;top:330px;width:300px;height:110px;overflow:auto;touch-action:none">
    <div style="height:600px">List</div></section>
  <button data-castkit-target="navigation-edge:top"
    style="position:absolute;left:32px;right:32px;top:0;height:24px;touch-action:none"></button>
  <button data-castkit-target="navigation-edge:right"
    style="position:absolute;right:0;top:24px;bottom:24px;width:24px;touch-action:none"></button>
</div>
<script>
  // Stand-ins for Slatecast's handlers: each records the request the way
  // navigationFeedback.ts does, in the same task as the release.
  let count = 0;
  const ask = view => { window.__castkitNavigation = {id: `request-${++count}`, view}; };
  const stage = document.querySelector('.stage');
  let start;
  stage.addEventListener('pointerdown', event => { start = event.clientY; });
  stage.addEventListener('pointerup', event => {
    if (start !== undefined && Math.abs(event.clientY - start) >= 48)
      ask(event.clientY > start ? 'queue' : 'calendar');
    start = undefined;
  });
  for (const [selector, view] of [
    ['[data-castkit-target="navigation-edge:top"]', 'queue'],
    ['[data-castkit-target="navigation-edge:right"]', 'kids-points'],
    ['section', 'queue'],
    ['[role="slider"]', null],
  ]) {
    const element = document.querySelector(selector);
    element.addEventListener('pointerdown', event => {
      event.stopPropagation();
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove', event => event.stopPropagation());
    element.addEventListener('pointerup', event => {
      event.stopPropagation();
      if (view) ask(view);
    });
  }
</script>"""


class SwipeReleasePathTests(unittest.IsolatedAsyncioTestCase):
    """Every touch path that asks for a view shows the destination drawn ahead, once."""

    async def asyncSetUp(self):
        from esphome_presto import ESPHomePrestoTransport
        from test_frame_slots import FakeFeed, build_frame

        self.playwright = await async_playwright().start()
        executable = os.environ.get("CASTKIT_TEST_CHROMIUM")
        self.browser = await self.playwright.chromium.launch(
            **({"executable_path": executable} if executable else {}),
            args=["--no-sandbox", "--disable-dev-shm-usage"],
        )
        viewport = {"width": 480, "height": 480}
        self.context = await create_browser_context(self.browser, {"viewport": viewport})
        self.page = await self.context.new_page()
        await self.page.set_content(SWIPE_PATHS_PAGE)
        self.transport = ESPHomePrestoTransport(
            {"mac": "02:00:00:00:00:01", "host": "127.0.0.1", "controls_url": "unused"},
            "a" * 44,
        )
        self.transport.control_task = asyncio.create_task(asyncio.sleep(3600))
        self.transport.has_slots = True
        frames = [build_frame(view, "a") for view in ("queue", "calendar", "kids-points")]
        self.transport.slots = {
            slot: {**frame, "frame_id": 300 + slot} for slot, frame in enumerate(frames)
        }
        self.shown, self.sent = [], []

        async def show_slot(slot, touch_id):
            self.shown.append(self.transport.slots[slot]["view"])
            frame_id = self.transport.slots[slot]["frame_id"]
            return ["frame", str(frame_id), str(touch_id), "0", "0", "0", "1"]

        async def send_frame(frame_id, touch_id, raw, is_motion=False):
            self.sent.append(raw)
            return ["frame", str(frame_id), str(touch_id), "0", "0", "1", "1"]

        self.transport.show_slot = show_slot
        self.transport.send_frame = send_frame
        self.session = DisplaySession(
            {"viewport": viewport},
            self.page,
            self.transport,
            {},
            asyncio.Event(),
            PreviewServer("test", 8),
            feed=FakeFeed(frames),
        )
        self.session.cdp = await self.context.new_cdp_session(self.page)
        targets = await self.page.evaluate(
            TARGETS_SCRIPT, {"attribute": "data-castkit-target", **viewport}
        )
        self.session.guard.remember(
            50,
            [
                Target(**{key: value for key, value in target.items() if key != "loading"})
                for target in targets
            ],
        )
        self.task = asyncio.create_task(self.session.input_loop())
        self.sequence = 0

    async def asyncTearDown(self):
        self.task.cancel()
        await asyncio.gather(self.task, *self.session.release_tasks, return_exceptions=True)
        self.transport.control_task.cancel()
        await asyncio.gather(self.transport.control_task, return_exceptions=True)
        await self.browser.close()
        await self.playwright.stop()

    async def contact(self, points):
        """One contact through `points`, released; returns the views shown at release."""
        shown, generation = len(self.shown), self.session.release_generation
        for index, (x, y) in enumerate([*points, (0, 0)]):
            self.sequence += 1
            phase = 0 if index == 0 else 2 if index == len(points) else 1
            await self.session.touches.put(
                ["touch", str(self.sequence), str(phase), str(x), str(y), "0", "50", "0"]
            )
            async with asyncio.timeout(3):
                while self.session.processed_touch != self.sequence:
                    if self.task.done():
                        self.task.result()
                    await asyncio.sleep(0.01)
        await asyncio.gather(*self.session.release_tasks)
        views = self.shown[shown:]
        # One release per request: a second show would move the generation twice.
        self.assertEqual(self.session.release_generation - generation, len(views))
        return views

    async def test_the_stage_gesture_shows_its_destination_once(self):
        self.assertEqual(
            await self.contact([(100, 280), (100, 300), (100, 360), (100, 420)]), ["queue"]
        )

    async def test_a_pull_from_the_top_edge_shows_its_destination(self):
        # Native touch: an edge owns its contact and never becomes the stage gesture.
        self.assertEqual(await self.contact([(240, 10), (240, 60), (240, 160)]), ["queue"])

    async def test_a_pull_from_the_right_edge_shows_the_left_swipe_view(self):
        self.assertEqual(await self.contact([(470, 200), (420, 200), (300, 200)]), ["kids-points"])

    async def test_a_drag_that_starts_on_a_scroll_list_and_asks_for_a_view_shows_it(self):
        self.assertEqual(await self.contact([(100, 420), (100, 380), (100, 340)]), ["queue"])

    async def test_a_vertical_drag_from_the_artwork_shows_its_destination(self):
        self.assertEqual(await self.contact([(240, 220), (240, 170), (240, 100)]), ["calendar"])

    async def test_a_contact_that_asks_for_nothing_shows_nothing(self):
        # A slider adjustment, a horizontal artwork drag, and a pull that returned.
        self.assertEqual(await self.contact([(100, 305), (300, 305), (420, 250)]), [])
        self.assertEqual(await self.contact([(300, 150), (250, 150), (160, 150)]), [])
        self.assertEqual(await self.contact([(100, 280), (100, 340), (100, 290)]), [])
        self.assertEqual(self.sent, [])

    async def test_a_request_made_before_the_contact_is_not_shown_again(self):
        self.assertEqual(await self.contact([(240, 10), (240, 60), (240, 160)]), ["queue"])
        # A tap on the scroll list asks for nothing new; the earlier request stays.
        await self.page.evaluate(
            "document.querySelector('section').replaceWith(document.createElement('section'))"
        )
        self.assertEqual(await self.contact([(100, 420)]), [])

    async def test_the_destination_stays_until_the_built_view_has_its_artwork(self):
        """No loading picture reaches the glass after a release shows a destination."""
        from test_frame_slots import build_frame, solid

        self.task.cancel()
        await asyncio.gather(self.task, return_exceptions=True)
        artwork = io.BytesIO()
        Image.new("RGB", (8, 8), (32, 96, 208)).save(artwork, "PNG")
        is_artwork_sent = asyncio.Event()

        async def slow_artwork(route):
            await asyncio.sleep(0.6)
            await route.fulfill(body=artwork.getvalue(), content_type="image/png")
            is_artwork_sent.set()

        await self.page.route("http://castkit.test/artwork.png", slow_artwork)
        await self.page.set_content(
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            '<main data-castkit-ready="true" style="position:absolute;inset:0;background:#111">'
            "<p>Queue</p></main>"
        )
        destination = build_frame("now-playing", "a", solid(9))
        self.session.feed = type(self.session.feed)([destination])
        # Firmware without slots: the destination goes as a frame, and no slot
        # loader shares the link with this test.
        self.transport.has_slots = False
        self.transport.slots = {}
        self.session.config.update(max_fps=20, heartbeat_seconds=30)
        sent = []

        async def acknowledge(frame_id, touch_id, raw, is_motion=False):
            sent.append((time.monotonic(), raw, self.session.preview.latest_png))
            return ["frame", str(frame_id), str(touch_id), "0", "0", "1", "1"]

        self.transport.send_frame = acknowledge
        running = asyncio.create_task(self.session.run(1, None))
        try:
            async with asyncio.timeout(3):
                while not sent:
                    await asyncio.sleep(0.01)
            await asyncio.sleep(0.3)
            before = len(sent)
            await self.session.release_swipe(
                7, {"navigation": None}, {"id": "request-1", "view": "now-playing"}
            )
            # The page builds the view the way Slatecast does: at once, with its
            # artwork still on the way.
            await self.page.evaluate("""() => {
              document.querySelector('main').innerHTML =
                '<img src="http://castkit.test/artwork.png" style="width:300px;height:300px">'
                + '<p>Now Playing</p>';
            }""")
            await asyncio.wait_for(is_artwork_sent.wait(), timeout=3)
            loaded_at = time.monotonic()
            async with asyncio.timeout(3):
                while len(sent) < before + 2:
                    await asyncio.sleep(0.01)
            await asyncio.sleep(0.3)
        finally:
            self.session.stop.set()
            await asyncio.gather(running, return_exceptions=True)
        after = sent[before:]
        self.assertEqual(after[0][1], destination["pixels"])
        # One live frame follows, after the artwork arrived, and it carries it.
        self.assertEqual(len(after), 2)
        self.assertGreater(after[1][0], loaded_at)
        picture = Image.open(io.BytesIO(after[1][2])).convert("RGB")
        self.assertEqual(picture.getpixel((150, 150)), (32, 96, 208))
