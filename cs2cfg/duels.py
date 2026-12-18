"""You against each player, read from a CS2 match replay on this PC.

A replay (``.dem``) holds every kill and every hit, so it answers what the
scoreboard cannot: how many times a player killed you and you killed them,
how hard they hit you, who won the opening duels, and what kind of match you
had (opening kills, trades, clutches, multi-kill rounds, KAST).

Read with demoparser2, which the app already ships for the utility columns
(:mod:`replay_stats`). One read is kept as a small JSON file beside the app's
data, keyed on the replay's size and time, so a replay is read once.
"""

from __future__ import annotations

import json
import math
import threading
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional

from . import replay_stats

TRADE_TICKS = 5 * 64        # a death avenged within five seconds is traded
CACHE = "duels"
VERSION = 1
_lock = threading.Lock()


class DuelError(ValueError):
    pass


def _sid(value: Any) -> str:
    text = str(value or "")
    if text.endswith(".0"):
        text = text[:-2]
    return text if len(text) == 17 and text.isdecimal() else ""


def _int(value: Any) -> int:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0
    return 0 if math.isnan(number) else int(number)


def _records(frame) -> List[Dict[str, Any]]:
    try:
        return [] if frame is None or frame.empty else frame.to_dict("records")
    except AttributeError:
        return []


def info(path: Path) -> Dict[str, Any]:
    """Map and size, cheap: only the replay's header is read."""
    from demoparser2 import DemoParser

    with replay_stats._demo_file(Path(path)) as demo:
        header = DemoParser(str(demo)).parse_header()
    return {"map": str(header.get("map_name") or "")}


def read(path: Path, me: str, cache_dir: Optional[Path] = None) -> Dict[str, Any]:
    """Head-to-head numbers between ``me`` (SteamID64) and everyone else."""
    path = Path(path)
    stat = path.stat()
    cached = None
    if cache_dir is not None:
        folder = Path(cache_dir) / CACHE
        cached = folder / f"{path.stem}-{stat.st_size}-{int(stat.st_mtime)}-{me}.json"
        try:
            data = json.loads(cached.read_text(encoding="utf-8"))
            if data.get("version") == VERSION:
                return data
        except (OSError, ValueError):
            pass
    with _lock:
        data = _read(path, me)
    if cached is not None:
        try:
            cached.parent.mkdir(parents=True, exist_ok=True)
            cached.write_text(json.dumps(data), encoding="utf-8")
        except OSError:
            pass
    return data


def _read(path: Path, me: str) -> Dict[str, Any]:
    try:
        from demoparser2 import DemoParser
    except (ImportError, OSError) as exc:
        raise DuelError("This build is missing the CS2 replay reader.") from exc
    try:
        with replay_stats._demo_file(path) as demo:
            parser = DemoParser(str(demo))
            header = parser.parse_header()
            ends = _records(parser.parse_event("round_end"))
            starts = _records(parser.parse_event("round_freeze_end"))
            deaths = _records(parser.parse_event(
                "player_death", player=["team_num"], other=["is_warmup_period"]))
            hurts = _records(parser.parse_event("player_hurt"))
            alive_ticks = [int(s["tick"]) for s in starts if s.get("tick") == s.get("tick")]
            alive = _records(parser.parse_ticks(["team_num", "is_alive"], ticks=alive_ticks)) \
                if alive_ticks else []
            roster = _records(parser.parse_player_info())
    except DuelError:
        raise
    except replay_stats.ReplayError as exc:
        raise DuelError(str(exc)) from exc
    except BaseException as exc:
        if not isinstance(exc, Exception) and type(exc).__name__ != "PanicException":
            raise
        raise DuelError("This replay could not be read.") from exc
    return summarize(str(header.get("map_name") or ""), me, ends, starts, deaths, hurts,
                     alive, roster)


def _round_of(tick: int, end_ticks: List[int]) -> int:
    for i, end in enumerate(end_ticks):
        if tick <= end:
            return i
    return -1                      # after the last finished round: left out


def summarize(map_name: str, me: str, ends, starts, deaths, hurts, alive, roster) -> Dict[str, Any]:
    """The numbers, from demoparser2's rows (split out so tests can feed rows)."""
    end_ticks = sorted(_int(e.get("tick")) for e in ends)
    winners = {i: _int(e.get("winner")) for i, e in
               enumerate(sorted(ends, key=lambda e: _int(e.get("tick"))))}
    rounds = len(end_ticks)
    players: Dict[str, Dict[str, Any]] = {}
    for p in roster:
        sid = _sid(p.get("steamid"))
        if sid:
            players[sid] = {"name": str(p.get("name") or ""), "team": _int(p.get("team_number"))}

    vs: Dict[str, Dict[str, Any]] = defaultdict(lambda: {
        "kills": 0, "deaths": 0, "hs": 0, "hs_by": 0, "dmg": 0, "dmg_by": 0,
        "openings_won": 0, "openings_lost": 0, "weapons_by": Counter()})
    mine = {"kills": 0, "deaths": 0, "opening_kills": 0, "opening_deaths": 0,
            "trades": 0, "traded": 0, "flash_assists": 0, "multi": Counter(),
            "clutches": [], "kast_rounds": 0, "damage": 0, "rounds": rounds}

    # Who was alive on each side when each round went live.
    live: Dict[int, Dict[int, set]] = defaultdict(lambda: defaultdict(set))
    for row in alive:
        r = _round_of(_int(row.get("tick")), end_ticks)
        sid = _sid(row.get("steamid"))
        if r >= 0 and sid and row.get("is_alive") and _int(row.get("team_num")) in (2, 3):
            live[r][_int(row.get("team_num"))].add(sid)
            players.setdefault(sid, {"name": str(row.get("name") or ""),
                                     "team": _int(row.get("team_num"))})

    by_round: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    for d in sorted(deaths, key=lambda d: _int(d.get("tick"))):
        if d.get("is_warmup_period") is True:
            continue
        r = _round_of(_int(d.get("tick")), end_ticks)
        if r >= 0:
            by_round[r].append(d)

    for r in range(rounds):
        events = by_round.get(r, [])
        my_kills = killed = assisted = traded = False
        survived = True
        my_team = 0
        for i, d in enumerate(events):
            att, vic = _sid(d.get("attacker_steamid")), _sid(d.get("user_steamid"))
            att_team, vic_team = _int(d.get("attacker_team_num")), _int(d.get("user_team_num"))
            tick = _int(d.get("tick"))
            if vic == me:
                my_team = vic_team
            elif att == me:
                my_team = att_team
            first = i == 0
            if att == me and vic and vic != me and att_team != vic_team:
                mine["kills"] += 1
                my_kills = True
                vs[vic]["kills"] += 1
                vs[vic]["hs"] += bool(d.get("headshot") is True)
                if first:
                    mine["opening_kills"] += 1
                    vs[vic]["openings_won"] += 1
                # A trade: the one I killed had just killed a teammate of mine.
                if any(_sid(p.get("attacker_steamid")) == vic and _sid(p.get("user_steamid")) != me
                       and tick - _int(p.get("tick")) <= TRADE_TICKS for p in events[:i]):
                    mine["trades"] += 1
            if vic == me:
                mine["deaths"] += 1
                survived = False
                if att and att != me:
                    vs[att]["deaths"] += 1
                    vs[att]["hs_by"] += bool(d.get("headshot") is True)
                    vs[att]["weapons_by"][str(d.get("weapon") or "")] += 1
                    if first:
                        mine["opening_deaths"] += 1
                        vs[att]["openings_lost"] += 1
                    # Traded: a teammate killed my killer soon after.
                    if any(_sid(n.get("user_steamid")) == att and
                           _int(n.get("tick")) - tick <= TRADE_TICKS for n in events[i + 1:]):
                        traded = True
            if _sid(d.get("assister_steamid")) == me:
                assisted = True
                if d.get("assistedflash") is True:
                    mine["flash_assists"] += 1
        count = sum(1 for d in events if _sid(d.get("attacker_steamid")) == me
                    and _int(d.get("attacker_team_num")) != _int(d.get("user_team_num")))
        if count >= 2:
            mine["multi"][min(count, 5)] += 1
        if my_kills or assisted or survived or traded:
            mine["kast_rounds"] += 1
        if traded:
            mine["traded"] += 1
        # A clutch: I was the last one standing on my side, with enemies left.
        team = my_team or next((t for t, s in live.get(r, {}).items() if me in s), 0)
        if team in (2, 3) and live.get(r):
            ours, theirs = set(live[r][team]), set(live[r][5 - team])
            for d in [None] + events:
                if d is not None:
                    ours.discard(_sid(d.get("user_steamid")))
                    theirs.discard(_sid(d.get("user_steamid")))
                if ours == {me} and theirs:
                    mine["clutches"].append({"vs": len(theirs), "won": winners.get(r) == team})
                    break

    for h in hurts:
        att, vic = _sid(h.get("attacker_steamid")), _sid(h.get("user_steamid"))
        dmg = min(_int(h.get("dmg_health")), 100)
        enemies = players.get(att, {}).get("team") != players.get(vic, {}).get("team")
        if att == me and vic and vic != me and enemies:
            mine["damage"] += dmg
            vs[vic]["dmg"] += dmg
        elif vic == me and att and att != me and enemies:
            vs[att]["dmg_by"] += dmg

    out_vs = {}
    for sid, row in vs.items():
        weapon = row.pop("weapons_by").most_common(1)
        row["weapon_by"] = weapon[0][0] if weapon else ""
        row["name"] = players.get(sid, {}).get("name", "")
        out_vs[sid] = row
    mine["multi"] = {str(k): v for k, v in sorted(mine["multi"].items())}
    mine["adr"] = round(mine["damage"] / rounds, 1) if rounds else None
    mine["kast"] = round(100 * mine["kast_rounds"] / rounds) if rounds else None
    nemesis = max(out_vs.items(), key=lambda kv: kv[1]["deaths"], default=None)
    victim = max(out_vs.items(), key=lambda kv: kv[1]["kills"], default=None)
    return {
        "version": VERSION, "map": map_name, "rounds": rounds, "me": me,
        "found_me": me in players,
        "players": players, "vs": out_vs, "mine": mine,
        "nemesis": nemesis[0] if nemesis and nemesis[1]["deaths"] else "",
        "victim": victim[0] if victim and victim[1]["kills"] else "",
    }
