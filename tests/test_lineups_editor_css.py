"""The lineup editor's Save lineup button must take clicks (shell footer is click-through)."""
import re
import unittest
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / 'cs2cfg' / 'web' / 'assets' / 'overlay'


class EditorFooterTakesClicks(unittest.TestCase):
    def test_shell_footer_rules_do_not_reach_the_editor_footer(self):
        css = (WEB / 'panel.css').read_text(encoding='utf-8')
        selectors = re.findall(r'(?:^|})([^{}]*\bfooter\b[^{}]*){', css)
        self.assertTrue(selectors)
        for selector in selectors:
            for part in selector.split(','):
                self.assertTrue(part.strip().startswith('body>footer'), part)

    def test_editor_footer_turns_clicks_back_on(self):
        css = (WEB / 'tools' / 'lineups.css').read_text(encoding='utf-8')
        rules = re.findall(r'\.lineup-editor header,\.lineup-editor footer\{([^}]*)\}', css)
        self.assertTrue(any('pointer-events:auto' in rule for rule in rules))


if __name__ == '__main__':
    unittest.main()
