# Learn research

This folder is the research and current reference material behind the Learn Paths tab. The evidence
briefs, measurement kit and visual system reference live here so anyone can read them, check them,
or disagree with them in public.

## What is here

| File | What it is | Status |
|---|---|---|
| [CURRICULUM.md](CURRICULUM.md) | Wallet knowledge coverage, tool connections and limits | Current |
| [LEARNING-SCIENCE.md](LEARNING-SCIENCE.md) | Which teaching techniques are proven to work, filtered by what an offline-default page can do | Current evidence brief, 18 primary sources |
| [MISCONCEPTIONS.md](MISCONCEPTIONS.md) | What people get wrong about seed phrases, ranked, with sources | Research brief behind the Learn rebuild; 5 of 13 items are labelled UNCONFIRMED |
| [PRIOR-ART.md](PRIOR-ART.md) | Teardown of 8 existing explainers, naming the teaching device each one uses | Current reference |
| [MEASUREMENT.md](MEASUREMENT.md) | The reader-session protocol, scoring rubric and pass bar | Ready, needs readers |
| [VISUAL-SYSTEM.md](VISUAL-SYSTEM.md) | The graphics, charts and motion system used by the Learn tab | Implemented reference, checked by contrast and geometry gates |
| [WALLET-FEATURE-RESEARCH.md](WALLET-FEATURE-RESEARCH.md) | Proposed future learning tools and acceptance criteria | Proposals, not shipped |

The Learn tab itself is the current implementation; the old planning and outline documents were removed after the rebuild shipped. The reader study has not been run, so comprehension claims remain unproven.

## How any number here was produced

Two instruments, both in the repository.

1. `tools/learn-readability.js`, run as `npm run test:readability`. It measures running prose per
   teaching segment. Tables, ASCII pipeline art, path cards and the glossary are counted separately
   and reported, so nothing is quietly dropped from the measurement. It compares against
   `tools/learn-readability-baseline.json`, which is written by the tool itself and never by hand.
   It ends in one of three states: measured and fine, measured and worse, or unable to measure. It
   never reports a pass it could not compute, and it always prints the gap to the 8th grade target so
   passing above target is visible rather than silent.
2. `test/learn-comprehension.html`, the reader session page. Five readers try three tasks, then answer
   five questions. The page has no network access and stores nothing, so it cannot report anything
   back on its own: the numbers come from a person who was in the room, and they are published as
   counts.

## The rules this research follows

- Every claim carries a source someone can check in one hop, or it is labelled UNCONFIRMED.
- A negative is never inferred from an absent document. Where a source's own page does not carry a
  widely repeated figure, that figure is listed as unconfirmed rather than repeated.
- A number produced by hand and a number produced by a script are different claims, and both are
  labelled.
- Where a source's evidence is weaker than the claim built on it, the brief says so, including the
  items that were dropped after checking.

## What is deliberately not here

The evidence cache stays local: the verbatim quote ledger and the cached page text of third party
sources are not republished, because they are other people's pages. The briefs cite each source by
title and URL instead, so the quotes can be re-checked at the source.
