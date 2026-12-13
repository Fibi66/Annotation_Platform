# Annotation Platform Builder: one-page overview

**What it is.** Each annotation project is a folder with one YAML definition, a data file and its
media. One engine reads every definition at startup and runs the project: admin, worker and
reviewer pages, the review loop, progress and pass rates, and a portal with each person's projects
and open work. Four projects run on it: call
transcripts (audio), street objects (image), code correctness (code), and LLM answer rating, which
was added later with two files and no code.

**Architecture.** One Node process on one port. Express serves the API, the media and the React app
(through Vite). The data is one SQLite file with five tables: items, tasks, annotations (one per
round), reviews and events. `shared/` holds the definition schema, the control library and the
answer schema. The browser, the server and `npm run check` all use these same files.

**Mechanism.** A definition lists *objects* to show (image, audio, or text and code, each bound to
an item field) and *controls* that collect answers (`bbox`, `segments`, `choice`, `text`). The
engine derives the answer schema from the controls. The browser checks answers early and the
server checks them again with the same code. A `choice` or `text` control marked `perRegion` attaches
to every box or segment, which is how each audio turn gets its own transcript with no audio-specific
code. Every project shares one task state machine. A status change succeeds only from the expected
status, so double clicks and stale tabs are refused cleanly.

**Decisions and trade-offs.**
- *Interpret definitions at runtime, and don't generate code.* Shared logic exists once. In exchange,
  anything the format cannot express needs a new control kind in the engine.
- *Store each round's answer as one JSON document in the schema's shape.* One rule validates it
  everywhere, and no orphaned values are left behind. In exchange, queries inside answers need JSON
  functions.
- *Freeze a definition once it has tasks.* Old work is never judged by rules it was not made for. In
  exchange, changing the rules mid-project takes a new project or a reset.
- *A person reviews every submission, and rework goes back to the same worker.* This is simple and
  fair, but it is the first thing to break at scale.
- *Sign-in is a user picker.* The server still checks the role on every request.

**What's next.** (1) Review at scale: sampling by worker reliability, gold tasks, agreement scores,
and an AI pre-review that flags likely mistakes. (2) A definition snapshot per task, so rules can
change mid-project. (3) Real accounts and admin pages for members, data upload and definitions.
(4) Paging and assignment by filter for 10,000+ tasks; Postgres beyond one machine. (5) JSONL and
COCO export.

**What was cut.** Drafts, conditional controls, reviewers editing answers, mixed-modality projects,
export, hosted deployment, real accounts, and the tasks of members who are removed.

**Assumptions.** Small projects (6 to 8 items each here) on one machine: in `npm run load-test`
(50 projects, 19,800 tasks) a submit took about 1 ms, the heaviest page 64 ms. A person has one role
per project. Media
sits in the project folder or at a public URL. The data is public or synthetic: CC0 photos, speech
generated with macOS `say`, and code and answers written for the demo.

**How each instance was created.** *Code correctness:* a definition and 8 synthetic functions; the
engine's core was built against it. *Street objects* and *call transcripts:* an engine commit for
the new media type (box drawing, or the waveform and segments), then a commit that adds only the
project folder. The per-turn transcripts were added later through the YAML alone. *LLM answer
rating:* one commit that changes two files. Setup, screenshots and commit links are in the
[README](../README.md).
