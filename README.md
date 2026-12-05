
# CineLink

### Graph-Based Movie Recommendation System

A collaborative research and software engineering project developed at the **Data Science Club, Eötvös Loránd University (ELTE), Budapest**.

CineLink combines graph databases, collaborative filtering, offline recommendation evaluation and full-stack web development to deliver personalized movie recommendations.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Neo4j](https://img.shields.io/badge/Neo4j-Graph_Database-4581C3?logo=neo4j&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![MovieLens](https://img.shields.io/badge/Dataset-MovieLens-orange)
![Tests](https://img.shields.io/badge/Validated_Tests-91-brightgreen)

---

## Project Overview

CineLink investigates whether graph-based user similarity can improve movie recommendations beyond traditional popularity-based approaches.

The project integrates historical MovieLens ratings into a Neo4j knowledge graph, evaluates a graph-based collaborative filtering algorithm against popularity baselines, and connects the recommendation engine to an interactive web application.

### Key Results

- **40.9% improvement in Recall@10**
- **32.3% improvement in NDCG@10**
- **29.5% improvement in Precision@10**
- **99.84% graph recommendation user coverage**
- **Zero detected train/test interaction leakage**
- **91 automated tests passed**

These improvements were measured against popularity baselines on a fixed MovieLens evaluation split.

## Features

- Personalized graph-based movie recommendations
- Movie browsing, searching and genre filtering
- User registration and authentication
- Movie ratings and personal bookmarks
- TMDB movie metadata and poster integration
- Interactive MovieLens research demonstration
- Recommendation scores and supporting-user counts
- Training-popularity and catalogue fallback strategies
- Read-only public demonstration mode
- Reproducible offline evaluation pipeline



## Application Showcase

### Movie Discovery

The CineLink homepage provides movie discovery, search, ratings, bookmarks and training-data popularity recommendations for users without an established preference profile.

![CineLink homepage](docs/images/homepage.webp)

### Graph-Based Recommendation Demo

The research interface demonstrates graph collaborative filtering using historical MovieLens users.

The example below shows MovieLens user 610, with 1,042 training ratings, 485 positively rated movies and 10 generated recommendations.

![Graph recommendation demo](docs/images/graph-demo.webp)

### Neo4j Graph Visualization

The following visualizations illustrate the actual movie preference graph stored in Neo4j.

| User–Movie–Genre Network | User Rating Network |
|:---:|:---:|
| ![Neo4j graph](docs/images/neo4j-graph.webp) | ![User rating network](docs/images/user-rating-network.webp) |

- Blue nodes represent MovieLens users.
- Red nodes represent movies.
- Pink nodes represent genres.
- Relationships connect users to rated movies and movies to their genres.

These visualizations show selected graph neighborhoods rather than the complete database.


## System Architecture

```mermaid
flowchart TD
    A[MovieLens Dataset] --> B[Data Validation and Preprocessing]
    B --> C[Train-Test Split]
    C --> D[Training Ratings]
    C --> E[Held-out Test Ratings]
    B --> F[MovieLens-TMDB Mapping]
    D --> G[(Neo4j Graph Database)]
    F --> G
    H[TMDB Metadata] --> G
    G --> I[Graph Collaborative Filtering]
    D --> J[Popularity Baseline]
    I --> K[Offline Evaluation]
    J --> K
    E --> K
    I --> L[Next.js Recommendation API]
    G --> L
    L --> M[Interactive Web Application]
    M --> N[Ratings and Bookmarks]
    N --> G
```

The offline experiment uses only historical training interactions for recommendation generation. Held-out test ratings are reserved for evaluation.

Website users are stored separately from historical MovieLens users.

## Graph Data Model

```mermaid
erDiagram
    MovieLensUser ||--o{ RATED : provides
    Movie ||--o{ RATED : receives
    User ||--o{ WEBSITE_RATING : provides
    Movie ||--o{ WEBSITE_RATING : receives
    User }o--o{ Movie : BOOKMARKED
    Movie }o--o{ Genre : IN_GENRE

    MovieLensUser {
        int userId
    }

    Movie {
        int id
        int movielensId
        string title
        string imageUrl
        int releaseYear
    }

    RATED {
        float rating
        int timestamp
    }

    WEBSITE_RATING {
        float rating
        int timestamp
    }

    User {
        string id
        string email
    }

    Genre {
        string name
    }
```

The diagram distinguishes historical and website ratings conceptually. Both are implemented using the `RATED` relationship type in Neo4j, with different source node labels.

### Main Graph Entities

| Entity | Purpose |
|---|---|
| `MovieLensUser` | Historical MovieLens users |
| `User` | Registered application users |
| `Movie` | Movies identified by TMDB and MovieLens IDs |
| `Genre` | Movie genre categories |
| `RATED` | Rating and timestamp information |
| `BOOKMARKED` | Saved movies |
| `IN_GENRE` | Movie-to-genre associations |

## Dataset

The project uses the MovieLens Latest Small dataset provided by GroupLens Research.

| Dataset characteristic | Count |
|---|---:|
| Original movies | 9,742 |
| Original ratings | 100,836 |
| MovieLens users | 610 |
| Tags | 3,683 |
| Validated movie mappings | 9,732 |
| Training ratings | 80,896 |
| Held-out test ratings | 19,940 |
| Imported training relationships | 80,870 |
| Excluded unmapped training ratings | 26 |
| Eligible evaluation users | 603 |

### Data Processing

1. Exploratory data analysis and dataset validation.
2. MovieLens-to-TMDB identifier mapping.
3. Deterministic per-user training/test split using seed 42.
4. Validation of duplicate interactions and train/test overlap.
5. Training-only import into Neo4j.
6. Graph integrity and repeat-import verification.
7. Offline recommendation generation and evaluation.

The validated movie mapping covers approximately 99.9% of the original movie catalogue.

## Recommendation Methodology

### Popularity Baseline

Movies are ranked by the number of distinct training users who rated them at least 4.0.

Previously rated movies are excluded from each user's recommendations.

Both the original and mapped-catalogue popularity baselines are evaluated.

### Graph-Based Collaborative Filtering

The Neo4j recommender identifies users with shared positive movie preferences.

```mermaid
flowchart LR
    A((Target User)) -->|Rated 4+| B[Shared Movie]
    C((Similar User)) -->|Rated 4+| B
    C -->|Rated 4+| D[Unseen Movie]
    D --> E[Recommendation Candidate]
```

The recommendation process:

1. Identify movies positively rated by the target user.
2. Find neighboring users who positively rated the same movies.
3. Calculate similarity using the number of shared liked movies.
4. Identify unseen movies liked by neighboring users.
5. Aggregate neighbor similarity scores for each candidate.
6. Rank candidates by score, supporting-user count and MovieLens ID.

The recommendation score is the sum of shared-like similarity weights contributed by supporting users. It is not a predicted star rating or probability.

The algorithm is implemented using Cypher graph queries.

### Application Personalization

Registered website users receive recommendations based on their own positive ratings and shared preferences with historical MovieLens users.

When graph candidates are unavailable, the application uses:

1. Training-data popularity recommendations.
2. Catalogue-based recommendations when training candidates are unavailable.

Previously rated and bookmarked movies are excluded.

These application fallback strategies are separate from the offline graph experiment.

## Experimental Evaluation

All models were evaluated using the same fixed per-user training/test split.

- Relevance threshold: rating of at least 4.0
- Binary relevance
- Macro-averaging across 603 eligible users
- Previously rated training movies excluded
- No popularity fallback applied to the evaluated graph model

### Model Comparison

| Metric | Popularity Baseline | Graph CF | Relative Improvement |
|---|---:|---:|---:|
| Precision@5 | 0.146600 | 0.181758 | +24.0% |
| Recall@5 | 0.060987 | 0.081006 | +32.8% |
| NDCG@5 | 0.160643 | 0.206724 | +28.7% |
| Precision@10 | 0.115423 | 0.149420 | +29.5% |
| Recall@10 | 0.092460 | 0.130299 | +40.9% |
| NDCG@10 | 0.150322 | 0.198885 | +32.3% |

The original and mapped-catalogue popularity baselines produced identical aggregate evaluation metrics.

### Recommendation Coverage

| Metric | Popularity | Graph CF |
|---|---:|---:|
| Users receiving recommendations | 610 | 609 |
| Generated top-10 recommendations | 6,100 | 6,090 |
| Overall user coverage | 100% | 99.84% |
| Eligible evaluation user coverage | 100% | 100% |



### Performance Visualization

![CineLink model performance comparison](docs/images/model-comparison.png)

Graph-based collaborative filtering outperformed both popularity baselines across all six evaluated metrics, with relative improvements ranging from 24.0% to 40.9%.

The largest improvement was observed in Recall@10, demonstrating improved retrieval of relevant movies on the evaluated MovieLens split.

An independent Python reference implementation verified the Neo4j recommendation rankings and scores for all 610 MovieLens users.

The graph model outperformed both popularity baselines across all six evaluated metrics.

See the [complete model comparison report](docs/MODEL_COMPARISON_REPORT.md) for experimental details.

## Technology Stack

| Layer | Technologies |
|---|---|
| Data processing | Python, Pandas, NumPy |
| Graph database | Neo4j, Cypher |
| Recommendation engine | Graph-based collaborative filtering |
| Evaluation | Precision@K, Recall@K, NDCG@K |
| Frontend | Next.js, React, Tailwind CSS |
| Backend | Node.js, Next.js API routes |
| Authentication | Auth.js |
| Movie metadata | TMDB API |
| Testing | Python unittest, Node.js test runner |
| Version control and CI | Git, GitHub, GitHub Actions |

## Repository Structure

```text
CineLink/
├── app/                    # Web application and API routes
├── components/             # Reusable interface components
├── lib/                    # Database and recommendation logic
├── scripts/                # Data processing and graph utilities
├── src/
│   ├── evaluation/         # Offline evaluation pipeline
│   └── recommenders/       # Popularity baseline
├── tests/                  # Automated tests
├── docs/                   # Technical documentation
├── public/                 # Static application assets
├── .github/                # CI workflows
├── .env.example             # Environment configuration template
└── README.md
```

Raw datasets, generated evaluation outputs and credentials are excluded from version control.

## Getting Started

### Prerequisites

- Git
- Node.js 22
- pnpm 8.12.1
- Python 3.12
- Neo4j Desktop or Docker Compose v2

### Installation

```bash
git clone https://github.com/Data-Science-Club-ELTE/Cinelink.git
cd Cinelink

corepack enable
corepack prepare pnpm@8.12.1 --activate

pnpm install --frozen-lockfile
```

Create a local environment configuration.

Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

macOS/Linux:

```bash
cp .env.example .env.local
```

Configure your own Neo4j connection and authentication secret.

Generate an authentication secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

For the normal local application, set:

```env
DEMO_MODE=false
NEXT_PUBLIC_DEMO_MODE=false
```

Never commit `.env.local` or share database credentials.

### Database Setup

Start your Neo4j Desktop database or use Docker Compose:

```bash
pnpm db:up
```

Skip the preceding command when using Neo4j Desktop.

Initialize the database:

```bash
pnpm setup-db
pnpm seed-db
```

Start the application:

```bash
pnpm dev
```

Open http://127.0.0.1:3000.

The initial development seed contains six fictional movies. The full graph recommender requires the MovieLens training import described below.

For detailed environment configuration and troubleshooting, see the [setup guide](docs/SETUP.md).

## Reproducing the Research Experiment

Download MovieLens Latest Small from:

https://grouplens.org/datasets/movielens/latest/

Extract the dataset into:

```text
data/raw/ml-latest-small/
```

Install the Python dependencies used for data preparation:

```bash
python -m pip install pandas==2.2.2 numpy==1.26.4
```

### Prepare the Dataset

```bash
python scripts/train_test_split.py
python scripts/export_movielens_mapping.py
python scripts/export_movie_metadata.py
```

### Import the Training Graph

Use a configured local Neo4j database.

```bash
node scripts/import-movielens.cjs
```

The preceding command performs a dry run.

Before the first V2 import, capture the original V1 graph snapshot:

```bash
node scripts/snapshot-v1.cjs
```

Do not recreate the snapshot after importing V2 data.

Apply and verify the import:

```bash
node scripts/import-movielens.cjs --apply-local
node scripts/verify-v2.cjs
node scripts/verify-v1-preservation.cjs
```

See the [Neo4j import report](docs/NEO4J_IMPORT_REPORT.md) for validation details and snapshot limitations.

### Generate Recommendations

For an individual MovieLens user:

```bash
node scripts/recommend-graph.cjs --user-id 1 --k 10
```

For all MovieLens users:

```bash
node scripts/recommend-graph.cjs --all-users --k 10
```

### Run Offline Evaluation

```bash
python -m src.evaluation.evaluate
python -m src.evaluation.compare_models
```

Generated reports and recommendation files are stored under `data/processed/`.

### Optional TMDB Metadata Enrichment

Obtain your own TMDB API key and configure it in `.env.local`.

Preview the demo enrichment:

```bash
node scripts/enrich-tmdb-metadata.cjs --demo
```

Apply the enrichment to the local database:

```bash
node scripts/enrich-tmdb-metadata.cjs --demo --apply-local
```

For the full mapped catalogue:

```bash
node scripts/enrich-tmdb-metadata.cjs --all --apply-local
```

Full enrichment can take considerable time and depends on TMDB availability.

## Research Demonstration

After importing the MovieLens training graph, start the application and sign in.

Open:

```text
http://127.0.0.1:3000/graph-demo
```

The research interface allows users to:

- Select historical MovieLens user IDs.
- Generate graph-based recommendations.
- Inspect recommendation ranks and scores.
- View supporting-user counts.
- Explore the offline model comparison.

MovieLens user 442 demonstrates a limitation of the graph model: a user without positively rated training movies may receive no graph recommendations.

## Testing and Validation

```bash
pnpm lint
pnpm typecheck
pnpm test
python -m unittest discover -s tests -v
pnpm check:secrets
pnpm build
```

With the application and database running:

```bash
pnpm test:integration
```

### Validated Checks

| Validation | Result |
|---|---|
| JavaScript automated tests | 15 passed |
| Python automated tests | 76 passed |
| HTTP integration checks | 13 passed |
| Train/test interaction overlap | 0 |
| Duplicate imported rating relationships | 0 |
| Independent graph scoring verification | Passed |
| V1 graph preservation during import | Passed |
| Repeat-import integrity | Passed |

## Team Contributions

CineLink was developed collaboratively by a four-member Data Science Club ELTE team.

| Team Member | Contributions |
|---|---|
| Aman | Project coordination, graph schema, Neo4j integration, offline evaluation, graph recommender, model comparison and application integration |
| Sarika | Exploratory data analysis, dataset validation and training/test split |
| Naz | MovieLens-to-TMDB mapping, mapping validation and export pipeline |
| Mina | Evaluation metrics, popularity baseline and automated testing |

The project combines the contributions of all team members across data preparation, recommendation research, software development and validation.

## Technical Documentation

### Data and Research

- [Dataset policy](docs/DATASET.md)
- [Train/test split validation](docs/split_validation.md)
- [Movie mapping report](docs/MAPPING_REPORT.md)
- [Evaluation methodology](docs/EVALUATION.md)
- [Popularity evaluation report](docs/EVALUATION_REPORT.md)
- [Graph recommendation report](docs/GRAPH_RECOMMENDATION_REPORT.md)
- [Model comparison report](docs/MODEL_COMPARISON_REPORT.md)

### Engineering

- [System architecture](docs/ARCHITECTURE.md)
- [Neo4j schema](docs/neo4j-schema.md)
- [Neo4j import and integrity report](docs/NEO4J_IMPORT_REPORT.md)
- [Original V1 baseline](docs/V1_BASELINE.md)
- [Local setup](docs/SETUP.md)
- [Security considerations](docs/SECURITY.md)
- [Team workflow](docs/TEAM_WORKFLOW.md)

Some documents describe earlier project milestones and should be interpreted in their original development context.

## Limitations and Future Work

- Evaluation uses a single fixed random split rather than chronological validation.
- Results are specific to the evaluated MovieLens dataset and experimental configuration.
- Statistical significance and confidence intervals have not been established.
- Shared-like similarity can favor popular movies and users with extensive rating histories.
- Cold-start users may require fallback recommendations.
- Unmapped and training-unseen movies limit candidate availability.
- Offline metrics do not establish real-world user satisfaction.
- Graph embeddings and Personalized PageRank remain potential future extensions.
- Authentication and dependency security require further review before production deployment.

Potential future research includes normalized similarity measures, temporal evaluation, graph embeddings, hybrid recommendation models and online user studies.

## Acknowledgements

- **Data Science Club ELTE** — project collaboration and research environment.
- **Eötvös Loránd University** — academic community.
- **GroupLens Research** — MovieLens dataset.
- **Neo4j** — graph database technology.
- **TMDB** — movie metadata and poster services.

### Data and Usage

MovieLens data is subject to the original dataset usage terms:

https://grouplens.org/datasets/movielens/

This product uses the TMDB API but is not endorsed or certified by TMDB.

TMDB metadata and images remain subject to TMDB's applicable terms and attribution requirements.

No API keys, database credentials or raw MovieLens datasets are distributed with this repository.

---

**CineLink | Data Science Club ELTE | 2026**

Exploring the connection between graph databases, data science and personalized recommendation systems.
