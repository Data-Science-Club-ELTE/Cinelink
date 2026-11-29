# MovieLens to TMDB Mapping Report

## Dataset

- Dataset: MovieLens Latest Small (September 2018)
- Source: GroupLens Research
- Input file: `data/raw/ml-latest-small/links.csv`

## Results

| Metric | Result |
|---|---:|
| Total movies | 9,742 |
| Valid mappings | 9,732 |
| Rejected mappings | 10 |
| Coverage | 99.90% |

### Rejection Reasons

- Missing TMDB IDs: 8
- Invalid IDs: 0
- TMDB collision rows: 2
- Duplicate MovieLens IDs: 0

## Known Collision

MovieLens IDs 6003 and 144606 both map to TMDB ID 4912.

Both mappings are excluded to avoid ambiguous matches.

## Output Files

All generated files are stored in `data/processed/`.

### validated_mapping.csv

- movieId: positive integer, unique
- tmdbId: positive integer, unique

### rejected_mapping.csv

- movieId
- tmdbId
- reason

### mapping_report.json

- Total, accepted, and rejected rows
- Coverage percentage
- Rejection reasons

The accepted mapping is sorted by movieId.

## Reproduce

Place the original links.csv file in `data/raw/ml-latest-small/`.

From the repository root, run:

`python scripts/export_movielens_mapping.py`

Run the mapping tests:

`python -m unittest discover -s tests -p "test_movielens_mapping.py" -v`

## Validation

The script checks missing and invalid IDs, duplicate MovieLens IDs, and TMDB collisions.

Duplicate and collision detection considers valid identifiers across all input rows, including partially invalid mappings.

Accepted mappings have unique movieId and tmdbId values. Results are sorted for consistent output.

All 11 automated mapping tests passed, including two additional regression tests covering duplicate identifiers in partially invalid rows.

The updated validation preserves the original mapping coverage of 99.90%.

## Notes

The export provides a validated one-to-one mapping for the CineLink Neo4j graph import.

It does not verify live TMDB API availability or movie metadata accuracy.

Raw MovieLens data and generated mapping exports should not be committed to GitHub.