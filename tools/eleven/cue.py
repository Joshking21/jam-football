"""Emotion cues for eleven_v3 commentary: audio tags by event and intensity, plus livelier punctuation in the spoken text.
The caption text in the game is unchanged."""
import re

MISS = ("SHOT_MISS", "BIG_CHANCE_MISS", "MISS_REACTION", "POST", "PENALTY_SAVED", "OFFSIDE")
BIG = ("GOAL", "GOAL_HEADER", "GOAL_LONG_RANGE", "GOAL_PENALTY", "LATE_DRAMA", "RED", "PENALTY_AWARDED")
ACTION = ("SHOT_SAVE", "SHOT_BLOCK", "CROSS", "THROUGH_BALL", "DRIBBLE", "CORNER", "FREE_KICK", "HEADER", "TACKLE",
          "INTERCEPTION", "LONG_BALL", "PASS_RUN", "FOUL", "YELLOW", "INJURY")


def bang(t: str) -> str:
    """Sentence ends become exclamations (questions stay)."""
    return re.sub(r"\.(\s|$)", r"!\1", t)


def cue(line: dict) -> tuple[str, float]:
    """(spoken text with audio tags, stability). v3 stability: 0.0 = most expressive."""
    k, n, t = line.get("key", ""), line.get("intensity", 1), line.get("voText") or line["text"]
    if line.get("voice") == "COL":
        if k == "GOAL_REACTION":
            return f"[laughs] [excited] {bang(t)}", 0.0
        if k in MISS:
            return f"[exasperated] [disbelief] {t}", 0.0
        return f"[animated] [passionate] {t}", 0.0
    if k in BIG or n >= 3:
        return f"[shouting] [ecstatic] {bang(t).upper() if len(t) < 40 else bang(t)}", 0.0
    if k in MISS:
        return f"[gasps] [shocked] Oh! {bang(t)}", 0.0
    if k in ACTION or n == 2:
        return f"[excited] [fast-paced] {bang(t)}", 0.0
    if k.startswith("FULL_TIME") or k in ("HALF_TIME", "DERBY_INTRO", "KICKOFF", "ADDED_TIME"):
        return f"[excited] [building anticipation] {bang(t)}", 0.0
    return f"[enthusiastic] {t}", 0.0
