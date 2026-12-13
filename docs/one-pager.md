# Markframe: one-page overview

**What it is.** Each annotation project is a folder with one YAML definition, a data file and its
media. One engine reads every definition and runs the project: admin, worker and reviewer pages,
the review loop, and progress and pass rates. Admins can also write a new project in the app,
checked and previewed as they type. Four projects run on it: call transcripts (audio), street
objects (image), code correctness (code), and LLM answer rating, added later with two files and no
code.

**Demo accounts.** Run `npm start` and sign in at http://localhost:3000 as `ada@example.com` (admin
of every project) or `sam@`, `wen@`, `lin@`, `kai@`, `mia@example.com`. Password: `label-demo-2026`.

**Architecture.** One Node process: Express serves the API, the media and the React app
(through Vite). One SQLite file holds five tables: items, tasks, annotations (one per round),
reviews and events. The browser, the server and `npm run check` share the schemas and control
library in `shared/`.

**Mechanism.** A definition lists *objects* to show (image, audio, or text and code, each bound to
an item field) and *controls* that collect answers (`bbox`, `segments`, `choice`, `text`). The
answer schema comes from the controls, and the browser and the server check answers with the same
code. A `choice` or `text` control marked `perRegion` attaches
to every box or segment, which is how each audio turn gets its own transcript with no audio-specific
code. Every project shares one task state machine. A status change succeeds only from the expected
status, so double clicks and stale tabs are refused.

**Decisions and trade-offs.**
- *Interpret definitions at runtime, and don't generate code.* Shared logic exists once. In exchange,
  anything the format cannot express needs a new control kind in the engine.
- *Store each round's answer as one JSON document in the schema's shape.* One rule validates it
  everywhere. In exchange, queries inside answers need JSON functions.
- *Freeze a definition once it has tasks.* Old work is never judged by rules it was not made for. In
  exchange, changing the rules mid-project takes a new project or a reset.
- *A person reviews every submission, and rework goes back to the same worker.* This is simple and
  fair, but it is the first thing to break at scale.
- *Accounts in a file, sessions in a signed cookie.* Nothing to run besides the app. In exchange,
  there are no invitations or password resets, and the server cannot end a session early.

**What's next.** (1) Review at scale: sampling by worker reliability, gold tasks, agreement scores,
and an AI pre-review that flags likely mistakes. (2) A definition snapshot per task, so rules can
change mid-project. (3) Invitations, password resets, SSO and media upload.
(4) Paging and assignment by filter for 10,000+ tasks; Postgres beyond one machine. (5) JSONL and
COCO export.

**What was cut.** Drafts, conditional controls, reviewers editing answers, mixed-modality projects,
export, hosted deployment, and the tasks of members who are removed.

**Assumptions.** Small projects (6 to 8 items each here) on one machine: in `npm run load-test` (50
projects, 19,800 tasks) a submit took about 1 ms, the heaviest page 64 ms. A person has one role per
project. Media sits in the project folder or at a public URL. The data is public or synthetic: CC0
photos, speech generated with macOS `say`, and code and answers written for the demo.

**How each instance was created.** *Code correctness:* the engine's core was built against it.
*Street objects* and *call transcripts:* an engine commit for the media type (boxes, or the waveform
and segments), then a commit with only the project folder; the per-turn transcripts came later
through the YAML alone. *LLM answer rating:* one commit, two files. Commit links are in the
[README](../README.md).