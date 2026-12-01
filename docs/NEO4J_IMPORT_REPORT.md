# CineLink — Neo4j Training Import and Integrity Report

## 1. Objective

Import the validated MovieLens training dataset into Neo4j using the V2 graph schema while preserving the existing V1 graph.

## 2. Input Data

| Dataset | Records |
|---|---:|
| Original MovieLens movies | 9,742 |
| Validated movie mappings | 9,732 |
| Original ratings | 100,836 |
| Training ratings | 80,896 |
| Test ratings | 19,940 |
| Training users | 610 |

## 3. Graph Schema

The V2 graph uses:

- MovieLensUser nodes with unique userId properties.
- Movie nodes identified by their TMDB IDs, with unique movielensId properties.
- RATED relationships containing rating and timestamp properties.
- Genre nodes connected to movies through IN_GENRE relationships.

MovieLens users remain separate from website users.

## 4. Import Method

The importer validates input files, rejects ambiguous mappings, checks train/test overlap, and imports only mapped training interactions.

Movie metadata is obtained from the MovieLens movies dataset. Existing V1 movie metadata is preserved.

The importer uses batched Cypher operations, MERGE statements, uniqueness constraints, and transactional count validation.

Database writes require an explicit --apply-local flag and a supported local Neo4j connection.

## 5. Import Results

| Metric | Result |
|---|---:|
| Mapped movies | 9,732 |
| MovieLens users | 610 |
| Imported training relationships | 80,870 |
| Excluded unmapped training ratings | 26 |
| Training rating import coverage | 99.968% |
| Test-set leakage | 0 |
| Duplicate rating relationships | 0 |

## 6. Integrity Verification

All executed integrity checks passed:

- Training relationships match source data.
- No duplicate rating relationships.
- No test-set leakage.
- Rating values, timestamps and TMDB IDs match.
- All 610 MovieLens user IDs match the training dataset.
- Movie mappings are correct and unique.
- Website and MovieLens users remain separate.
- All 10 original V1 nodes were preserved.
- All 12 original V1 relationships were preserved.
- Repeating the import produced identical verified user, movie and rating counts.

The complete Python test suite also passed: 61 out of 61 tests.

## 7. Reproduction Instructions

From the repository root, prepare the train/test split and validated mapping files, configure the local Neo4j connection, and run:

```powershell
python scripts/export_movie_metadata.py
node scripts/import-movielens.cjs
node scripts/snapshot-v1.cjs
node scripts/import-movielens.cjs --apply-local
node scripts/verify-v2.cjs
node scripts/verify-v1-preservation.cjs
```

Repeat the import and verification to check idempotency:

```powershell
node scripts/import-movielens.cjs --apply-local
node scripts/verify-v2.cjs
node scripts/verify-v1-preservation.cjs
```

The snapshot must be created before the first V2 import and retained locally. Generated datasets, snapshots and database credentials must not be committed.

## 8. Limitations

- Twenty-six training ratings were excluded because their movies lacked validated mappings.
- Newly created movie nodes contain MovieLens titles and genres with placeholder poster images, rather than complete TMDB metadata.
- V1 preservation was verified against the existing local development graph, not a production database.
- The snapshot comparison checks original node properties strictly. On databases containing existing mapped TMDB movies, the intentional addition of movielensId may require an adjusted comparison.
- Full website integration testing is separate from the graph integrity checks.
- The Neo4j graph provides the foundation for graph-based recommendations. The evaluated recommendation algorithm is currently the popularity baseline.

## 9. Conclusion

The MovieLens training graph was successfully imported into Neo4j with no detected test-set leakage or duplicate rating relationships. The existing local V1 graph was preserved during the initial import, and repeat-import safety was verified for the imported users, movie mappings and rating relationships.