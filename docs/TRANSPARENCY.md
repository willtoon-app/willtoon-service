# Transparency report

Counts only: no names, no case details. What we could hand over if we had to is in `docs/SECURITY_MODEL.md` ("What each
part sees"): what we store of pages and lines is sealed bytes, under keys made in the user's browser that we store only
locked. Our code opens a project only in the GPU job, during a task the user started. The GPU job's private key, which we
hold, would open a project together with a copy of one of its tasks (kept by our GPU host up to 7 days): the threat
model there (§4) says so.

## Edition 1 (the first, empty edition)
**Period:** since launch ({{launch date}}) until {{edition date}}.

| What | Count |
|---|---|
| Requests from authorities for user data (police, courts, other public bodies) | 0 |
| ↳ of which we answered with data | 0 |
| Requests to preserve a user's files | 0 |
| Copyright takedown notices received | 0 |
| ↳ of which led to files being removed | 0 |
| Counter-notices received | 0 |
| Reports of abuse under the Acceptable Use Policy | 0 |
| Accounts closed by us (abuse, repeat infringement, a legal order) | 0 |
| Reports of illegal content passed to authorities | 0 |

## When it is updated
Once a year, for the past twelve months, each {{month of the yearly edition}}; earlier when a count changes in a way users
should know about. Every edition stays in this file's history (git), and a new edition is added above the older ones.
