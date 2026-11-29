# MovieLens to TMDB Mapping Export

## Description

This script creates a clean one-to-one mapping between MovieLens movie IDs and TMDB IDs for the CineLink recommendation system.

Dataset: MovieLens Latest Small (September 2018).

## Validation

The script:

- Removes missing and invalid IDs.
- Excludes duplicate MovieLens IDs.
- Excludes conflicting TMDB IDs.
- Detects duplicate identifiers across all input rows, including partially invalid mappings.
- Sorts accepted mappings for reproducibility.
- Creates a report with coverage and rejection counts.

## Output Files

### data/processed/validated_mapping.csv

- movieId: positive integer, unique
- tmdbId: positive integer, unique

### data/processed/rejected_mapping.csv

- movieId
- tmdbId
- reason

### data/processed/mapping_report.json

- Total rows
- Accepted rows
- Rejected rows
- Coverage percentage
- Rejection reasons

## How to Run

Place links.csv in `data/raw/ml-latest-small/`.

From the repository root, run:

`python scripts/export_movielens_mapping.py`

## Run Tests

`python -m unittest discover -s tests -p "test_movielens_mapping.py" -v`

All 11 automated mapping tests passed, including regression tests for duplicate MovieLens IDs and TMDB collisions involving partially invalid rows.

## Results

| Metric | Result |
|---|---:|
| Total mappings | 9,742 |
| Accepted mappings | 9,732 |
| Rejected mappings | 10 |
| Coverage | 99.90% |

The results should remain identical when the script is run again with the same input.

## Integration

The validated mapping is used to associate MovieLens movies with TMDB identifiers during the CineLink Neo4j graph import.

## Dataset

MovieLens Latest Small, GroupLens Research.

https://grouplens.org/datasets/movielens/

Raw datasets and generated mapping exports should not be committed to GitHub.