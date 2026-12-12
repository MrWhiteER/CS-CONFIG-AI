"""Players you have met before: across every match the app knows about.

For each player in one match this answers: how many other games you shared,
how often as a teammate and as an opponent, your wins and losses against
them, how hard they were to play against (the share of those games you
lost), their K/D next to yours, and -- for matches with a replay on this PC
(:mod:`duels`) -- how many times they killed you and you killed them.

Players are told apart by their Steam account (CS2 matches, replays) or
their FACEIT id (FACEIT matches); a CS2 row without an account falls back to
the name. FACEIT and Steam ids are never guessed into one person.
"""

from __future__ import annotations

import json
import re
import threading
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

BOARDS = "faceit-boards"       # FACEIT scoreboards kept once fetched
_SAFE = re.compile(r"^[A-Za-z0-9-]{8,64}$")
_lock = threading.Lock()


# ---------------------------------------------------------------------------
# FACEIT scoreboards (demos.stats), kept so old matches can still be counted.


def save_board(cache_dir: Path, board: Dict[str, Any]) -> None:
    found = str(board.get("match_id") or "")
    if not _SAFE.match(found) or not board.get("teams"):
        return
    folder = Path(cache_dir) / BOARDS
    try:
        folder.mkdir(parents=True, exist_ok=True)
        tmp = folder / f"{found}.tmp"
        tmp.write_text(json.dumps(board), encoding="utf-8")
        tmp.replace(folder / f"{found}.json")
    except OSError:
        pass


def load_board(cache_dir: Path, found: str) -> Optional[Dict[str, Any]]:
    if not _SAFE.match(found or ""):
        return None
    try:
        return json.loads((Path(cache_dir) / BOARDS / f"{found}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


# ---------------------------------------------------------------------------
# One match -> who was there, on which side, and how it went.


def _kd(kills: Any, deaths: Any) -> Optional[float]:
    try:
        k, d = float(kills), float(deaths)
    except (TypeError, ValueError):
        return None
    return round(k / d, 2) if d else round(k, 2)


def cs2_roster(m: Dict[str, Any]) -> List[Dict[str, Any]]:
    out = []
    players = m.get("players") or []
    mine = next((p for p in players if p.get("you")), None)
    if mine is None:
        return out
    for p in players:
        if p is mine:
            continue
        account = str(p.get("account") or "")
        key = "s:" + account if account else "n:" + str(p.get("name") or "").strip().lower()
        if key in ("n:", "s:"):
            continue
        out.append({"key": key, "name": str(p.get("name") or ""), "avatar": p.get("avatar") or "",
                    "steam64": account,
                    "teammate": p.get("team") == mine.get("team"),
                    "kd": _kd(p.get("kills"), p.get("deaths"))})
    return out


def faceit_roster(board: Dict[str, Any], me: str) -> Tuple[List[Dict[str, Any]], Optional[bool]]:
    """Everyone but ``me`` (FACEIT player id) and whether my team won."""
    teams = board.get("teams") or []
    my_team = next((i for i, t in enumerate(teams)
                    for p in t.get("players") or [] if str(p.get("player_id")) == me), None)
    if my_team is None:
        return [], None
    out = []
    for i, t in enumerate(teams):
        for p in t.get("players") or []:
            pid = str(p.get("player_id") or "")
            if not pid or pid == me:
                continue
            steam = str(p.get("steam64") or "")
            out.append({"key": "f:" + pid, "name": str(p.get("nickname") or ""),
                        "avatar": str(p.get("avatar") or ""),
                        "steam64": steam if len(steam) == 17 and steam.isdigit() else "",
                        "faceit": str(p.get("nickname") or ""), "teammate": i == my_team,
                        "kd": _kd(p.get("kills"), p.get("deaths"))})
    return out, bool(teams[my_team].get("won"))


def _my_kd(m: Dict[str, Any]) -> Optional[float]:
    return _kd(m.get("kills"), m.get("deaths"))


# ---------------------------------------------------------------------------
# The index across every match.


def rosters(matches: Iterable[Dict[str, Any]], boards: Dict[str, Dict[str, Any]],
            faceit_me: str) -> List[Dict[str, Any]]:
    """Each match as {id, won, tied, played_at, my_kd, players:[...]}."""
    out = []
    for m in matches:
        src, found = m.get("source"), str(m.get("match_id") or "")
        if src == "cs2":
            players, won = cs2_roster(m), m.get("won")
        else:
            board = boards.get(found)
            if not board:
                continue
            players, won = faceit_roster(board, faceit_me)
            if won is None:
                won = m.get("won")
        if not players:
            continue
        out.append({"id": f"{src}:{found}", "source": src, "match_id": found,
                    "won": won, "tied": bool(m.get("tied")), "score": m.get("score") or "",
                    "played_at": m.get("played_at") or 0, "my_kd": _my_kd(m),
                    "map": m.get("map") or "", "players": players})
    return out


def _vs_for(duel: Dict[str, Any], p: Dict[str, Any]) -> Dict[str, Any]:
    """This player's line in a replay: by Steam account, else by name
    (FACEIT servers show the FACEIT nickname in game)."""
    vs = duel.get("vs") or {}
    if p.get("steam64"):
        return vs.get(p["steam64"]) or {}
    name = (p.get("name") or "").strip().lower()
    return next((v for v in vs.values() if name and str(v.get("name") or "").strip().lower() == name), {})


def _blank() -> Dict[str, Any]:
    return {"games": 0, "with": 0, "with_wins": 0, "against": 0, "against_wins": 0,
            "against_losses": 0, "their_kd": [], "my_kd": [], "last": 0, "last_map": "",
            "killed_me": 0, "i_killed": 0, "dmg_by": 0, "dmg": 0, "duel_games": 0}


def build(rows: List[Dict[str, Any]], duels: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Totals per player key. ``duels``: match id -> duels.read() result."""
    index: Dict[str, Dict[str, Any]] = {}
    for row in rows:
        duel = duels.get(row["id"]) or {}
        for p in row["players"]:
            t = index.setdefault(p["key"], {**_blank(), "matches": []})
            t["games"] += 1
            t["matches"].append(row["id"])
            if p["teammate"]:
                t["with"] += 1
                t["with_wins"] += row["won"] is True
            else:
                t["against"] += 1
                t["against_wins"] += row["won"] is True
                t["against_losses"] += row["won"] is False and not row["tied"]
            if p["kd"] is not None:
                t["their_kd"].append(p["kd"])
            if row["my_kd"] is not None:
                t["my_kd"].append(row["my_kd"])
            if row["played_at"] >= t["last"]:
                t["last"], t["last_map"] = row["played_at"], row["map"]
            vs = _vs_for(duel, p)
            if vs:
                t["duel_games"] += 1
                t["killed_me"] += vs.get("deaths", 0)
                t["i_killed"] += vs.get("kills", 0)
                t["dmg_by"] += vs.get("dmg_by", 0)
                t["dmg"] += vs.get("dmg", 0)
    return index


def _avg(values: List[float]) -> Optional[float]:
    return round(sum(values) / len(values), 2) if values else None


def tough(t: Dict[str, Any]) -> Optional[int]:
    """How hard they were to play against, 0-100.

    Mostly the share of games against them that you lost; nudged by the
    kill duel between you two when a replay told us (dying to them more than
    you kill them makes them harder), never past the 0-100 range.
    """
    if not t["against"]:
        return None
    lost = t["against_losses"] / t["against"]
    duel = t["killed_me"] + t["i_killed"]
    if duel:
        lost = 0.7 * lost + 0.3 * (t["killed_me"] / duel)
    return max(0, min(100, round(lost * 100)))


def for_match(row_id: str, rows: List[Dict[str, Any]], duels: Dict[str, Dict[str, Any]]
              ) -> Dict[str, Any]:
    """Per player in ``row_id``: this game, and every other game with them."""
    this = next((r for r in rows if r["id"] == row_id), None)
    if this is None:
        return {"players": {}}
    others = build([r for r in rows if r["id"] != row_id], duels)
    duel = duels.get(row_id) or {}
    out = {}
    for p in this["players"]:
        t = others.get(p["key"])
        here = _vs_for(duel, p)
        entry = {"name": p["name"], "teammate": p["teammate"],
                 "here": {k: here.get(k) for k in ("kills", "deaths", "hs", "hs_by", "dmg", "dmg_by",
                                                   "openings_won", "openings_lost", "weapon_by")}
                 if here else None}
        if t:
            entry["before"] = {
                "games": t["games"], "with": t["with"], "with_wins": t["with_wins"],
                "against": t["against"], "against_wins": t["against_wins"],
                "against_losses": t["against_losses"], "tough": tough(t),
                "their_kd": _avg(t["their_kd"]), "my_kd": _avg(t["my_kd"]),
                "last": t["last"], "last_map": t["last_map"],
                "killed_me": t["killed_me"], "i_killed": t["i_killed"],
                "duel_games": t["duel_games"]}
        out[p["key"]] = entry
    return {"players": out, "mine": duel.get("mine"), "rounds": duel.get("rounds"),
            "nemesis": duel.get("nemesis") or "", "victim": duel.get("victim") or "",
            "has_replay": bool(duel)}


def rivals(rows: List[Dict[str, Any]], duels: Dict[str, Dict[str, Any]], limit: int = 5
           ) -> Dict[str, List[Dict[str, Any]]]:
    """Across all games: who you meet most, who beats you, your best partners."""
    index = build(rows, duels)
    names: Dict[str, str] = {}
    faces: Dict[str, str] = {}
    for r in rows:
        for p in r["players"]:
            names[p["key"]] = p["name"] or names.get(p["key"], "")
            if str(p.get("avatar") or "").startswith("https://"):
                faces[p["key"]] = p["avatar"]

    def card(key: str, t: Dict[str, Any]) -> Dict[str, Any]:
        return {"key": key, "name": names.get(key, ""), "avatar": faces.get(key, ""),
                "games": t["games"],
                "against": t["against"], "against_losses": t["against_losses"],
                "with": t["with"], "with_wins": t["with_wins"], "tough": tough(t),
                "killed_me": t["killed_me"], "i_killed": t["i_killed"]}

    met = [(k, t) for k, t in index.items() if t["games"] >= 2]
    return {
        "met_most": [card(k, t) for k, t in sorted(met, key=lambda kv: -kv[1]["games"])[:limit]],
        "toughest": [card(k, t) for k, t in sorted(
            (kv for kv in met if kv[1]["against"] >= 2), key=lambda kv: -(tough(kv[1]) or 0))[:limit]],
        "best_partners": [card(k, t) for k, t in sorted(
            (kv for kv in met if kv[1]["with"] >= 2),
            key=lambda kv: -(kv[1]["with_wins"] / kv[1]["with"]))[:limit]],
        "nemesis": [card(k, t) for k, t in sorted(
            (kv for kv in index.items() if kv[1]["killed_me"]),
            key=lambda kv: -kv[1]["killed_me"])[:limit]],
    }


# ---------------------------------------------------------------------------
# Which replay on this PC belongs to which match.


def replay_for(m: Dict[str, Any], demos_on_disk: List[Dict[str, Any]],
               rosters_by_demo: Dict[str, set]) -> Optional[str]:
    """The path of this match's replay, if one is on this PC.

    FACEIT replays carry the match id in their name. A CS2 replay is matched
    by its players: most of the match's Steam accounts must be in it.
    """
    found = str(m.get("match_id") or "")
    if m.get("source") != "cs2":
        prefix = f"faceit_{found[2:10]}"
        hit = next((d for d in demos_on_disk if d["name"].startswith(prefix)), None)
        return hit["path"] if hit else None
    accounts = {str(p.get("account")) for p in m.get("players") or [] if p.get("account")}
    if len(accounts) < 4:
        return None
    best, best_overlap = None, 0
    for path, people in rosters_by_demo.items():
        overlap = len(accounts & people)
        if overlap > best_overlap:
            best, best_overlap = path, overlap
    return best if best_overlap >= max(4, len(accounts) - 2) else None


# ---------------------------------------------------------------------------
# One player, in full: the page that slides open from their avatar.

# Where to check a Steam account for cheating, smurfing or bans. Built here
# from a fixed list and the player's SteamID64 only, so a page can never ask
# the app to open anything else.
CHECK_SITES = {
    "steam": ("Steam", "https://steamcommunity.com/profiles/{steam64}"),
    "leetify": ("Leetify", "https://leetify.com/app/profile/{steam64}"),
    "csstats": ("csstats.gg", "https://csstats.gg/player/{steam64}"),
    "csdb": ("csdb.gg", "https://csdb.gg/stats/{steam64}/"),
    "faceitfinder": ("FACEIT finder", "https://steamdb.com/en/tools/faceit-finder/{steam64}"),
    "steamiduk": ("SteamID.uk", "https://steamid.uk/profile/{steam64}"),
}
FACEIT_PAGE = "https://www.faceit.com/en/players/{nickname}"
_NICK = re.compile(r"^[A-Za-z0-9_.\-]{2,32}$")


def link(site: str, steam64: str = "", nickname: str = "") -> str:
    """The address of one check site for this player, or "" if not allowed."""
    if site == "faceit":
        return FACEIT_PAGE.format(nickname=nickname) if _NICK.match(nickname or "") else ""
    entry = CHECK_SITES.get(site)
    if not entry or not (len(steam64 or "") == 17 and steam64.isdigit()):
        return ""
    return entry[1].format(steam64=steam64)


def profile(key: str, rows: List[Dict[str, Any]], duels: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """Everything about one player across every shared game."""
    games = []
    name, avatar, steam64, faceit = "", "", "", ""
    for r in sorted(rows, key=lambda r: r["played_at"] or 0, reverse=True):
        p = next((p for p in r["players"] if p["key"] == key), None)
        if p is None:
            continue
        name = name or p["name"]
        avatar = avatar or p.get("avatar") or ""
        steam64 = steam64 or p.get("steam64") or ""
        faceit = faceit or p.get("faceit") or ""
        vs = _vs_for(duels.get(r["id"]) or {}, p)
        games.append({"id": r["id"], "source": r.get("source"), "map": r["map"],
                      "played_at": r["played_at"], "score": r.get("score", ""),
                      "teammate": p["teammate"], "won": r["won"], "tied": r["tied"],
                      "their_kd": p["kd"], "my_kd": r["my_kd"],
                      "i_killed": vs.get("kills") if vs else None,
                      "killed_me": vs.get("deaths") if vs else None,
                      "weapon_by": (vs or {}).get("weapon_by", "")})
    if key.startswith("s:") and not steam64:
        steam64 = key[2:]
    t = build([r for r in rows if any(p["key"] == key for p in r["players"])], duels).get(key) \
        or {**_blank(), "matches": []}
    maps: Dict[str, Dict[str, int]] = {}
    for g in games:
        m = maps.setdefault(g["map"] or "", {"games": 0, "wins": 0, "losses": 0, "against": 0})
        m["games"] += 1
        m["wins"] += g["won"] is True
        m["losses"] += g["won"] is False and not g["tied"]
        m["against"] += not g["teammate"]
    # Current run against them: how many games in a row you won or lost.
    streak, kind = 0, ""
    for g in games:
        if g["teammate"] or g["tied"] or g["won"] is None:
            continue
        now = "won" if g["won"] else "lost"
        if kind and now != kind:
            break
        kind, streak = now, streak + 1
    sites = [{"site": k, "name": v[0]} for k, v in CHECK_SITES.items()] if steam64 else []
    if faceit:
        sites.append({"site": "faceit", "name": "FACEIT"})
    return {
        "key": key, "name": name, "avatar": avatar if avatar.startswith("https://") else "",
        "steam64": steam64, "faceit": faceit, "sites": sites,
        "games": t["games"], "with": t["with"], "with_wins": t["with_wins"],
        "against": t["against"], "against_wins": t["against_wins"],
        "against_losses": t["against_losses"], "tough": tough(t),
        "their_kd": _avg(t["their_kd"]), "my_kd": _avg(t["my_kd"]),
        "killed_me": t["killed_me"], "i_killed": t["i_killed"], "dmg": t["dmg"],
        "dmg_by": t["dmg_by"], "duel_games": t["duel_games"],
        "first": games[-1]["played_at"] if games else 0,
        "last": games[0]["played_at"] if games else 0,
        "streak": {"kind": kind, "count": streak},
        "maps": [{"map": k, **v} for k, v in sorted(maps.items(), key=lambda kv: -kv[1]["games"])],
        "matches": games[:50],
    }
