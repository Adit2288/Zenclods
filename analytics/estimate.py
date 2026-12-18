"""Estimate a station's share of similar reports using distance-weighted nearest neighbours."""
import json
import math
import sys
from datetime import datetime

def estimate(history, station, target, weather):
    # No names, identifiers of people, descriptions or exact locations are used.
    def distance(row):
        day = abs(target.weekday() - int(row["weekday"]))
        hour = abs(target.hour - int(row["hour_of_day"]))
        mismatch = weather != "Unknown" and row["weather"] != weather
        month = abs(target.month - int(row["month_no"]))
        return math.sqrt((min(hour, 24 - hour) / 6) ** 2 +
                         (min(day, 7 - day) / 3) ** 2 +
                         (min(month, 12 - month) / 6) ** 2 + int(mismatch))
    if len(history) < 30:
        raise ValueError("Need at least 30 historical reports")
    ranked = sorted((distance(r), int(r["station_id"])) for r in history)
    limit = ranked[max(15, math.isqrt(len(history))) - 1][0]
    neighbours = [(1 / (0.5 + d), s) for d, s in ranked if d <= limit]
    return round(100 * sum(w for w, s in neighbours if s == station) /
                 sum(w for w, _ in neighbours), 2)

if __name__ == "__main__":
    payload = json.load(sys.stdin)
    print(estimate(payload["rows"], payload["station"],
                   datetime.fromisoformat(payload["target"]), payload["weather"]))
