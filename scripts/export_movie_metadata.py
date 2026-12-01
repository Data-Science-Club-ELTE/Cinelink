"""Export MovieLens movie metadata for the Neo4j import."""

import csv
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent

SOURCE = BASE / "data/raw/ml-latest-small/movies.csv"
OUTPUT = BASE / "data/processed/movie_metadata.json"


def export_metadata():
    movies = {}

    with SOURCE.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)

        required = {"movieId", "title", "genres"}

        if not required.issubset(reader.fieldnames or []):
            raise ValueError("Missing required movie columns")

        for row in reader:
            movie_id = int(row["movieId"])
            title = row["title"].strip()

            if movie_id <= 0 or not title:
                raise ValueError(f"Invalid movie: {movie_id}")

            if movie_id in movies:
                raise ValueError(f"Duplicate movie ID: {movie_id}")

            movies[movie_id] = {
                "title": title,
                "genres": [
                    genre
                    for genre in row["genres"].split("|")
                    if genre and genre != "(no genres listed)"
                ],
            }

    if not movies:
        raise ValueError("Movie metadata is empty")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)

    OUTPUT.write_text(
        json.dumps(movies, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(f"Movie metadata exported: {len(movies)}")
    print(f"Saved to: {OUTPUT}")


if __name__ == "__main__":
    export_metadata()
