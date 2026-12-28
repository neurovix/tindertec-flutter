# Architecture

ConectaTec (TinderTec) is a Flutter app that uses Supabase as its backend. There
is no server of our own.

```mermaid
flowchart LR
  subgraph app["Flutter app"]
    gate["Auth gate"]
    signup["Sign-up steps<br/>profile and photos"]
    home["Swipe, likes,<br/>matches, profile"]
    premium["Premium screens"]
  end

  subgraph supabase["Supabase"]
    auth["Auth"]
    db[("PostgreSQL<br/>users, likes, matches")]
    storage[("Storage<br/>photos")]
  end

  stores["In-app purchases"]
  stripe["Stripe"]

  gate -->|no session| signup
  gate -->|session| home
  signup --> auth
  signup -->|compressed photos| storage
  signup --> db
  home <--> db
  home --> premium
  premium --> stores
  premium --> stripe
  premium -->|premium status| db
```

## Data model

```mermaid
erDiagram
  USERS ||--o{ USER_PHOTOS : has
  USERS ||--o{ USER_LIKES : gives
  USERS ||--o{ MATCHES : "takes part in"
  USERS ||--o{ USER_SWIPES : "counts per day"
  USERS ||--o{ USER_HAS_LIFE_HABITS : chooses
  LIFE_HABITS ||--o{ USER_HAS_LIFE_HABITS : "is chosen in"
  DEGREES ||--o{ USERS : studies
  GENDERS ||--o{ USERS : identifies
  INTERESTS ||--o{ USERS : "is interested in"
  LOOKING_FOR ||--o{ USERS : "is looking for"
```

## Main decisions

- One like per pair. A unique constraint stops the same person from liking
  someone twice.
- One row per match. The two user ids are stored in order, so a match cannot
  appear twice with the people swapped.
- The session decides the first screen. The auth gate listens to Supabase
  and shows the welcome screen or the home screen.
