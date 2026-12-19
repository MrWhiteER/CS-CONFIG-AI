import unittest

from tools import verify


class VerifyShardTests(unittest.TestCase):
    def test_every_check_runs_exactly_once(self):
        commands = [['python', '-m', 'unittest'], ['node', 'tools/brand_new.cjs']]
        commands += [['node', 'tools/' + name] for name in verify.SECONDS if name.endswith('.cjs')]
        for total in (1, 3, 4, 20):
            parts = [verify.shard(commands, i, total) for i in range(1, total + 1)]
            self.assertEqual(sorted(sum(parts, [])), sorted(commands))


if __name__ == '__main__':
    unittest.main()
