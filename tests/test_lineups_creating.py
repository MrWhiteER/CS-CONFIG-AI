"""Player-triggered app pictures with fake frames; no real game folders."""
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
from cs2cfg.overlay.settings import read
from cs2cfg.overlay.tools.lineups import creating


class CreatingPictures(unittest.TestCase):
    def test_keys_default_to_separate_keys_and_reject_collisions(self):
        settings = read({}, strict=True)
        self.assertEqual(settings['overlay_lineups_picture_key'], 'F8')
        self.assertEqual(settings['overlay_lineups_create_key'], 'F9')
        for changes in ({'overlay_lineups_create_key': 'F8'},
                        {'overlay_lineups_picture_key': 'F9'},
                        {'overlay_panel_hotkey': 'Ctrl+Alt+F9'},
                        {'overlay_hotkey': 'Ctrl+F8'},
                        {'overlay_lineups_create_key': 'F9;quit'}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                read(changes, strict=True)
        settings = read({'overlay_lineups_create_key': 'F8'})
        self.assertNotEqual(settings['overlay_lineups_picture_key'], settings['overlay_lineups_create_key'])
        settings = read({'overlay_lineups_create_key': 'F10'}, strict=True)
        self.assertEqual(settings['overlay_lineups_create_key'], 'F10')

    def test_order_retake_failure_cancel_and_saved_location(self):
        import tempfile
        from pathlib import Path
        from cs2cfg.lineups.creating import CreatingSession, crop_frame
        frame = (4, 4, bytes(range(64)))
        shots = iter(range(1, 100))
        capture = Mock(side_effect=lambda: (4, 4, bytes([next(shots)])*64))
        keys = []
        def factory(key, callback):
            handle = Mock()
            keys.append(handle)
            return handle
        session = CreatingSession(capture, hotkey=factory)
        session.wait()
        self.assertEqual(session.waiting, 'stand')
        keys[0].start.assert_called_once()
        capture.side_effect = OSError('failed')
        session.press()
        self.assertEqual(session.waiting, 'stand')
        capture.side_effect = lambda: (4, 4, bytes([next(shots)])*64)
        session.press()
        self.assertEqual(session.waiting, 'aim')
        keys[0].close.assert_not_called()
        session.press()
        keys[0].close.assert_called_once()
        self.assertTrue(session.snapshot()['review'])
        session.wait('aim')
        session.press()
        keys[1].close.assert_called_once()
        self.assertEqual(crop_frame(frame, [.25,.25,.5,.5]), (2,2,frame[2][20:28]+frame[2][36:44]))
        with self.assertRaises(ValueError):
            crop_frame(frame, [0,0,2,1])
        with tempfile.TemporaryDirectory() as directory:
            saved = session.save({'stand':{'crop':[.25,.25,.5,.5],'marker':[.2,.3]}}, directory)
            for image in saved.values():
                path = Path(directory)/'lineups'/image['file']
                self.assertTrue(path.is_file())
                self.assertIn(Path(directory)/'lineups'/'pictures', path.parents)
            self.assertEqual(saved['stand']['marker'], [.2,.3])
        session.wait('stand')
        session.cancel()
        keys[2].close.assert_called_once()
        self.assertFalse(session.active)
        self.assertEqual(session.frames, {})

    def test_app_wiring_hides_panel_excludes_status_and_reopens_review(self):
        from cs2cfg.overlay.service import OverlayService
        from cs2cfg.lineups.creating import PictureHotkey
        service = OverlayService()
        service._settings.update(overlay_enabled=True, overlay_tools=['lineups'], overlay_lineups_create_key='F9')
        service.panel = Mock(visible=False)
        state = SimpleNamespace(overlay=service)
        with patch.object(PictureHotkey, 'start'), patch.object(PictureHotkey, 'close'), patch('cs2cfg.overlay.hud.Hud') as hud, patch('cs2cfg.lineups.window_capture.capture_cs2', side_effect=[(2,2,bytes(range(16))),(2,2,bytes(range(1,17)))]) as capture, patch('cs2cfg.launcher.launch_via_steam') as launch:
            answer = creating(state, {'action':'start'})
            self.assertTrue(answer['active'])
            hud.assert_called_once_with(exclude_from_capture=True, register_hotkeys=False)
            service.panel.window.hide.assert_called_once()
            capture.assert_not_called()
            service.creating_session.press()
            service.creating_session.press()
            self.assertEqual(capture.call_count, 2)
            service.panel.toggle.assert_called_once()
            self.assertTrue(creating(state, {'action':'status'})['review'])
            creating(state, {'action':'cancel'})
            self.assertIsNone(service.creating_session)
            launch.assert_not_called()


class PictureFixes(unittest.TestCase):
    def test_retake_replaces_frame_and_bumps_shot(self):
        from cs2cfg.lineups.creating import CreatingSession
        frames = iter([(1, 1, b'\x01'*4), (1, 1, b'\x02'*4), (1, 1, b'\x03'*4)])
        session = CreatingSession(lambda: next(frames), hotkey=lambda k, c: Mock())
        session.wait(); session.press(); session.press()
        first = session.snapshot()
        self.assertTrue(first['review'])
        session.wait('stand'); session.press()
        second = session.snapshot()
        self.assertTrue(second['review'])
        self.assertGreater(second['shot'], first['shot'])
        self.assertNotEqual(second['frames']['stand'], first['frames']['stand'])
        self.assertEqual(second['frames']['aim'], first['frames']['aim'])
        session.cancel()
        self.assertFalse(session.snapshot()['review'])

    def test_same_game_picture_twice_is_not_kept_as_aim(self):
        from cs2cfg.lineups.creating import CreatingSession
        stale = (1, 1, b'\x05'*4)
        frames = iter([stale, stale, (1, 1, b'\x06'*4)])
        session = CreatingSession(lambda: next(frames), hotkey=lambda k, c: Mock())
        session.wait(); session.press()
        session.press()
        self.assertEqual(session.waiting, 'aim')
        self.assertNotIn('aim', session.frames)
        self.assertIn('did not change', session.text)
        session.press()
        review = session.snapshot()
        self.assertTrue(review['review'])
        self.assertNotEqual(review['frames']['stand'], review['frames']['aim'])

    def test_panel_refresh_carries_no_picture_data(self):
        from cs2cfg.lineups.creating import CreatingSession
        from cs2cfg.overlay.tools.lineups import _creating_summary
        frames = iter([(1, 1, b'\x01'*4), (1, 1, b'\x02'*4)])
        session = CreatingSession(lambda: next(frames), hotkey=lambda k, c: Mock())
        session.wait(); session.press(); session.press()
        state = SimpleNamespace(overlay=SimpleNamespace(creating_session=session))
        summary = _creating_summary(state)
        self.assertTrue(summary['review'])
        self.assertNotIn('frames', summary)
        self.assertEqual(set(session.snapshot()['frames']), {'stand', 'aim'})
        self.assertIsNone(_creating_summary(SimpleNamespace(overlay=SimpleNamespace(creating_session=None))))

    def test_saved_pictures_are_read_once_until_changed(self):
        import tempfile
        from pathlib import Path
        from cs2cfg.lineups import creating as module
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)/'lineups'/'pictures'/'a'
            folder.mkdir(parents=True)
            (folder/'stand.png').write_bytes(b'one')
            row = {'pictures': {'stand': {'file': 'pictures/a/stand.png'}}}
            first = module.pictures(row, directory)['stand']
            with patch.object(Path, 'read_bytes', side_effect=AssertionError('read again')):
                self.assertEqual(module.pictures(row, directory)['stand'], first)
            (folder/'stand.png').write_bytes(b'second')
            self.assertNotEqual(module.pictures(row, directory)['stand'], first)

    def test_save_problems_become_plain_notice(self):
        from cs2cfg.overlay.tools import lineups as tool
        overlay = SimpleNamespace(creating_session=None, cancel_creating=Mock(), lineups_notice='')
        state = SimpleNamespace(overlay=overlay)
        with patch.object(tool, 'data', return_value={}):
            tool.change(state, {'action': 'save', 'map': 'mirage', 'row': {}, 'picture_edits': {}})
            self.assertEqual(overlay.lineups_notice, 'Could not save your change. Take pictures first.')
            with patch('cs2cfg.lineups.mine.save', side_effect=AttributeError('x')):
                tool.change(state, {'action': 'save', 'map': 'mirage', 'row': {}})
            self.assertTrue(overlay.lineups_notice.startswith('Could not save your change.'))
