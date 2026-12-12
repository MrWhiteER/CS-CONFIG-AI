"""Players met before (cs2cfg.encounters) and replay duels (cs2cfg.duels)."""

import tempfile
import unittest
from pathlib import Path

from cs2cfg import duels, encounters

ME, A, B = "76561190000000001", "76561190000000002", "76561190000000003"


def cs2(mid, won, players, tied=False):
    return {"source": "cs2", "match_id": mid, "won": won, "tied": tied, "played_at": int(mid[-1]),
            "kills": 20, "deaths": 10, "map": "de_mirage",
            "players": [{"name": "me", "you": True, "team": 0, "account": ME}] + players}


def pl(acc, team, name="p", k=10, d=10):
    return {"name": name, "account": acc, "team": team, "kills": k, "deaths": d}


class Encounters(unittest.TestCase):
    def setUp(self):
        self.matches = [cs2("m1", True, [pl(A, 1, "Ann"), pl(B, 0, "Bob")]),
                        cs2("m2", False, [pl(A, 1, "Ann", 30, 5)]),
                        cs2("m3", False, [pl(A, 1, "Ann"), pl(B, 0, "Bob")]),
                        cs2("m4", True, [pl(B, 0, "Bob")])]
        self.rows = encounters.rosters(self.matches, {}, "")

    def test_met_before_counts_other_games_only(self):
        out = encounters.for_match("cs2:m3", self.rows, {})["players"]
        ann, bob = out["s:" + A], out["s:" + B]
        self.assertEqual(ann["before"]["games"], 2)
        self.assertEqual((ann["before"]["against_wins"], ann["before"]["against_losses"]), (1, 1))
        self.assertEqual(ann["before"]["tough"], 50)
        self.assertFalse(ann["teammate"])
        self.assertEqual((bob["before"]["with"], bob["before"]["with_wins"]), (2, 2))

    def test_kill_duels_from_replays(self):
        d = {"cs2:m1": {"vs": {A: {"kills": 1, "deaths": 3}}},
             "cs2:m2": {"vs": {A: {"kills": 2, "deaths": 4}}}}
        ann = encounters.for_match("cs2:m3", self.rows, d)["players"]["s:" + A]["before"]
        self.assertEqual((ann["killed_me"], ann["i_killed"], ann["duel_games"]), (7, 3, 2))
        # Lost both? no: 1 of 2 -> 50%, nudged up by 7 of 10 duels lost.
        self.assertEqual(ann["tough"], 56)

    def test_first_time_and_rivals(self):
        out = encounters.for_match("cs2:m1", encounters.rosters(self.matches[:1], {}, ""), {})
        self.assertNotIn("before", out["players"]["s:" + A])
        rivals = encounters.rivals(self.rows, {})
        self.assertEqual(rivals["met_most"][0]["games"], 3)
        self.assertEqual(rivals["best_partners"][0]["name"], "Bob")

    def test_player_page(self):
        d = {"cs2:m1": {"vs": {A: {"kills": 1, "deaths": 3, "weapon_by": "awp"}}}}
        page = encounters.profile("s:" + A, self.rows, d)
        self.assertEqual((page["name"], page["steam64"], page["games"]), ("Ann", A, 3))
        self.assertEqual(page["maps"], [{"map": "de_mirage", "games": 3, "wins": 1, "losses": 2, "against": 3}])
        self.assertEqual(page["streak"], {"kind": "lost", "count": 2})
        self.assertEqual(page["matches"][-1]["weapon_by"], "awp")
        self.assertIn("leetify", [s["site"] for s in page["sites"]])
        self.assertEqual(encounters.profile("s:nobody", self.rows, {})["games"], 0)

    def test_check_links_only_from_the_list(self):
        self.assertEqual(encounters.link("leetify", A), "https://leetify.com/app/profile/" + A)
        self.assertEqual(encounters.link("steam", A), "https://steamcommunity.com/profiles/" + A)
        self.assertEqual(encounters.link("evil", A), "")
        self.assertEqual(encounters.link("leetify", "../x"), "")
        self.assertEqual(encounters.link("faceit", nickname="a/b?c"), "")

    def test_faceit_boards_kept_and_read(self):
        tmp = Path(tempfile.mkdtemp())
        board = {"match_id": "1-abcdef12-3456", "teams": [
            {"won": True, "players": [{"player_id": "me", "nickname": "Edy", "kills": 20, "deaths": 10},
                                      {"player_id": "x", "nickname": "Xi", "kills": 5, "deaths": 9}]},
            {"won": False, "players": [{"player_id": "y", "nickname": "Yo", "kills": 9, "deaths": 15}]}]}
        encounters.save_board(tmp, board)
        self.assertEqual(encounters.load_board(tmp, "1-abcdef12-3456"), board)
        self.assertIsNone(encounters.load_board(tmp, "../x"))
        players, won = encounters.faceit_roster(board, "me")
        self.assertTrue(won)
        self.assertEqual({p["name"]: p["teammate"] for p in players}, {"Xi": True, "Yo": False})

    def test_replay_matched_by_players(self):
        m = cs2("m5", True, [pl(str(int(A) + i), i % 2) for i in range(9)])
        people = {str(int(A) + i) for i in range(9)} | {ME}
        self.assertEqual(encounters.replay_for(m, [], {"r.dem": people, "x.dem": {ME}}), "r.dem")
        self.assertIsNone(encounters.replay_for(m, [], {"x.dem": {ME, A}}))
        f = {"source": "faceit", "match_id": "1-abcdef12-3456"}
        self.assertEqual(encounters.replay_for(f, [{"name": "faceit_abcdef12_mirage.dem", "path": "p"}], {}), "p")


class Duels(unittest.TestCase):
    def test_round_numbers(self):
        def death(t, att, vic, at, vt, hs=False, weapon="ak47"):
            return {"tick": t, "attacker_steamid": att, "user_steamid": vic, "attacker_team_num": at,
                    "user_team_num": vt, "headshot": hs, "weapon": weapon}
        ends = [{"tick": 1000, "winner": 2}, {"tick": 2000, "winner": 3}]
        starts = [{"tick": 10}, {"tick": 1010}]
        alive = [{"tick": t, "steamid": s, "team_num": n, "is_alive": True}
                 for t in (10, 1010) for s, n in ((ME, 2), (A, 3), (B, 3))]
        deaths = [death(100, ME, A, 2, 3, hs=True), death(150, ME, B, 2, 3),       # round 1: opening + 2K
                  death(1100, A, ME, 3, 2, weapon="awp")]                          # round 2: opening death
        hurts = [{"attacker_steamid": ME, "user_steamid": A, "dmg_health": 100},
                 {"attacker_steamid": A, "user_steamid": ME, "dmg_health": 120}]
        roster = [{"steamid": ME, "name": "me", "team_number": 2}, {"steamid": A, "name": "Ann", "team_number": 3},
                  {"steamid": B, "name": "Bob", "team_number": 3}]
        out = duels.summarize("de_mirage", ME, ends, starts, deaths, hurts, alive, roster)
        vs = out["vs"][A]
        self.assertEqual((vs["kills"], vs["deaths"], vs["hs"], vs["dmg"], vs["dmg_by"]), (1, 1, 1, 100, 100))
        self.assertEqual((vs["openings_won"], vs["openings_lost"], vs["weapon_by"]), (1, 1, "awp"))
        mine = out["mine"]
        self.assertEqual((mine["opening_kills"], mine["opening_deaths"], mine["multi"]), (1, 1, {"2": 1}))
        self.assertEqual((mine["kast"], mine["adr"]), (50, 50.0))
        self.assertEqual(mine["clutches"], [{"vs": 2, "won": True}, {"vs": 2, "won": False}])
        self.assertEqual((out["nemesis"], out["victim"]), (A, A))


if __name__ == "__main__":
    unittest.main()
