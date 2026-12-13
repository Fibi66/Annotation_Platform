# Annotation Platform Builder

Describe an annotation project in one YAML file, put it in a folder next to its data, and the app
turns it into a working annotation platform. The admin gets a page to import items and hand out
tasks. Workers get a workspace built from the definition. Reviewers get a queue where they pass work
or send it back to the same worker with a comment.

Four projects are built this way:

| Project | Media | Items | What workers do |
| --- | --- | --- | --- |
| **Call transcripts** | audio | 6 synthetic support calls | Mark each speaker turn on the waveform and type what was said in it |
| **Street objects** | image | 8 CC0 street photos | Draw a box around every person, car, bicycle and dog |
| **Code correctness** | text (code) | 8 short Python functions | Decide whether the code does what its description says, and explain why |
| **LLM answer rating** | text | 8 questions with model answers | Score accuracy, helpfulness and clarity from 1 to 5, then give a reason |

The first three are the required instances. The fourth was added afterwards with two files and no
code changes (see [How each project was made](#how-each-project-was-made)). The design is summed up
on one page in [docs/one-pager.md](docs/one-pager.md): architecture, mechanism, trade-offs, what's
next, what was cut and the assumptions.

![A worker fixing a returned audio task](docs/screenshots/audio-worker.png)

## Run it

You need Node.js 22.22 or newer (24 LTS recommended) and npm.

```bash
npm start
```

The first run installs the dependencies. Then open http://localhost:3000. To use another port:

```bash
PORT=3100 npm start
```

It all runs in one Node process. Tasks and answers go to a SQLite file, `storage/app.db`. The images
and audio are in the repo, so nothing is fetched from the internet while it runs.

Sign in by clicking a name. There are no passwords in this demo (see [Limits](#limits-and-assumptions)).
The portal lists your projects, your role in each one and what is waiting for you.

### Try the whole loop

1. Sign in as **Ada** (admin) and open *Call transcripts*. Click **Import**, then **Create tasks**.
   On the **Tasks** tab, tick a few tasks and assign them to Sam.
2. Switch user to **Sam** (worker) and click **Start the next task**. For each turn, pick *caller* or
   *agent* (or press 1 or 2). Click the waveform where the turn starts and press **Mark start** (or `[`),
   then click where it ends and press **Mark end** (or `]`). Dragging across the waveform works too.
   Type what was said. Then **Submit**.
3. Switch to **Wen** (reviewer) and open the next task in the queue. Tick the checklist items the
   answer gets right, write a comment and click **Return to worker**.
4. Back as Sam, the task is first in the list (**Fix the next returned task**). It opens with Wen's
   comment and Sam's earlier answer filled in. Fix it and submit again.
5. As Wen, the page now says what changed since the last round. Click **Pass**.
6. As Ada, the **Overview** tab shows progress and pass rates. Each task's page shows every round,
   every review and every event.

The other projects work the same way. The table below shows who does what in each.

## Sample users

Everyone is listed once in [`projects/users.yaml`](projects/users.yaml). Each project's
`project.yaml` gives people their roles, so one person can have different roles in different
projects: Sam works on calls and reviews photos, and Wen does the opposite.

| User | Call transcripts | Street objects | Code correctness | LLM answer rating |
| --- | --- | --- | --- | --- |
| Ada Park | admin | admin | admin | admin |
| Sam Rivera | worker | reviewer | | |
| Wen Li | reviewer | worker | | |
| Lin Chen | worker | worker | worker | |
| Kai Novak | | reviewer | reviewer | reviewer |
| Mia Torres | | | worker | worker |

## How it works

A project is a folder under `projects/`. When the server starts, it reads every folder, checks each
definition and serves it. Nothing is generated: the pages read the definition when they load and
build the workspace from a small set of parts. There is a view for each kind of object (image,
audio, text or code) and an input for each kind of control (boxes, time segments, single choice,
free text).

```mermaid
flowchart TB
  F["project folder<br/>YAML, data, media"] --> L["loader<br/>checks it"]
  L --> S["server<br/>checks roles"]
  S <--> DB[("SQLite")]
  S --> W["pages built from<br/>the definition"]
```

From the controls, the app works out what one answer must look like. The browser checks an answer
before it is sent and points at the field that is missing or wrong. The server checks it again with
the same code and refuses anything that does not fit.

Every project shares the same task flow. The admin creates and assigns tasks, the worker submits,
and the reviewer passes the task or returns it with a comment to the same worker, who fixes it and
submits again. The pages call `assigned` *To do* and `submitted` *Waiting for review*.

```mermaid
stateDiagram-v2
  [*] --> unassigned: create
  unassigned --> assigned: assign
  assigned --> submitted: submit
  submitted --> passed: pass
  submitted --> returned: return
  returned --> submitted: fix
```

Each change of status happens only if the task is still in the status the page expected. So a
double click, two open tabs, or two reviewers on the same task cannot both win: the second one is
told what happened instead. Every change is also written as an event.

## Defining a project

`project.yaml` has these fields:

| Field | Meaning |
| --- | --- |
| `name`, `description` | Shown on the portal card and at the top of every page |
| `instructions` | Shown above every task (optional) |
| `data.file` | The items, relative to the folder: a YAML or JSON list, or JSONL. Every item has a unique `id`. |
| `members` | User ids for `admin`, `worker` and `reviewer` |
| `objects` | What the worker sees: `image`, `audio` or `text`, each bound to a field of the item with `value: $field`. A text object with `language: python` is shown as code with line numbers. |
| `controls` | What the worker answers (see below) |
| `review.checklist` | The points a reviewer ticks for each submission |

| Control | The worker... | Stored as |
| --- | --- | --- |
| `bbox` | draws boxes on an image object, one label per box | a list of `{id, label, x, y, width, height}` in percent of the image |
| `segments` | marks time ranges on an audio object, one label per range | a list of `{id, label, start, end}` in seconds |
| `choice` | picks one option (words or numbers) | the option |
| `text` | types free text | the text |

Every control can also have a `title`, a `hint` and `required: true`. A `choice` or `text` control
with `perRegion: true` and a `target` belongs to each box or segment on that object instead of to
the whole item. It is shown for the selected region, and its value is saved inside that region.
*Call transcripts* uses this for the words of each turn:

```yaml
controls:
  - name: turns
    type: segments
    title: Speaker turns
    target: call
    labels: [caller, agent]
    required: true
  - name: transcript
    type: text
    title: What was said in this turn
    perRegion: true
    target: call
    required: true
```

An answer to that project looks like this:

```json
{
  "turns": [
    { "id": "r1", "label": "caller", "start": 0.4, "end": 5.0,
      "transcript": "Hi, I ordered a desk lamp last week, but it was shipped to my old address." },
    { "id": "r2", "label": "agent", "start": 5.59, "end": 8.72,
      "transcript": "I'm sorry about that. Can you give me the order number?" }
  ]
}
```

The admin's **Definition** tab shows the YAML and its version. It also shows the JSON Schema of an
answer, with the rules JSON Schema cannot express listed under it (such as *end > start*), and you
can download the schema.

**Changing a definition later.** Every task keeps the version of the definition it was created
with. The version is a hash of the objects, the controls and the review checklist. You can always
change the name, description, instructions and members. If you change the other parts after tasks
exist, the server skips that project at startup and explains why, so old answers are never read
with the wrong controls. On a test setup, `npm run reset` deletes all tasks of all projects (stop
the server first).

## Creating a new project

1. Make a folder `projects/<id>`. The folder name becomes the project id in the URLs.
2. Put the items in `data/items.yaml` (or `.json` / `.jsonl`), and any images or audio in `media/`.
   In the items, refer to media by path inside the folder (`media/photo-01.jpg`) or by an `https://` URL.
3. Write `project.yaml`.
4. Run `npm run check` and fix each problem it reports, until it says *Everything looks good*.
5. Restart `npm start`.
6. Sign in as the project's admin, then click **Import** and **Create tasks**, and assign the tasks.

No code is written at any step. A small example:

```yaml
# projects/review-sentiment/project.yaml
name: Review sentiment
description: Label the sentiment of short product reviews.
instructions: Read the review and pick the sentiment it expresses.
data:
  file: data/items.yaml
members:
  admin: [ada]
  worker: [lin]
  reviewer: [kai]
objects:
  - name: review
    type: text
    title: Review
    value: $text
controls:
  - name: sentiment
    type: choice
    title: Sentiment
    options: [positive, neutral, negative]
    required: true
review:
  checklist:
    - The sentiment matches the review
```

```yaml
# projects/review-sentiment/data/items.yaml
- { id: r1, text: "Arrived quickly and works as described." }
- { id: r2, text: "The lid broke on the second day." }
```

When something is wrong, `npm run check` gives the file, line and column, and says what to fix:

```text
llm-rating        1 problem
  projects/llm-rating/project.yaml:14:12 members.worker[0]: there is no user "mya" in users.yaml
```

A typo in a field name is reported the same way (`controls[0].colour: unknown field "colour"`).
The server runs the same checks at startup. It skips a broken project, keeps the others running, and
lists what failed on the sign-in page. Items are checked again when the admin imports them. An item
that lacks a field an object needs, or names a media file that is missing, is skipped with the
reason. The rest are imported. Import adds new ids only and never overwrites an item it already has.

## How each project was made

Each project went in its own commit. When a project needed something the engine could not do yet,
such as drawing boxes or showing a waveform, that came first in a separate engine commit. That
commit added a general feature, and no project name appears anywhere in the engine code.

**Code correctness (text and code).** This was the first project, added in
[`055714b`](https://github.com/Fibi66/abaka_takehome/commit/055714b) with the definition loader. It
has two text objects (the description and the code, with `language: python`) and two required
controls: a `choice` between *correct* and *buggy*, and a `text` reason. The items in
`data/items.jsonl` are short Python functions written for this repo. Some of them have a planted bug.
The shared task flow (import, assignment, submitting, review and rework) was built and tested
against this project in steps 3 to 5.

**Street objects (image).** The engine commit
[`e6d84b3`](https://github.com/Fibi66/abaka_takehome/commit/e6d84b3) added image objects, box
drawing and media serving. The project commit
[`ab44391`](https://github.com/Fibi66/abaka_takehome/commit/ab44391) only adds the folder
(`project.yaml`, `data/items.yaml`, eight photos and `CREDITS.md`) and a test. The definition is one
image object, a `bbox` control with four labels, and an optional note. In the workspace, you pick a
label (or press 1 to 4) and drag to draw. Drag a box's tag to move it, drag its corners to resize
it, use the arrow keys to nudge it, and press Delete to remove it. Boxes are saved in percent of the
image, so they stay on their object at any window size. Reviewers see the same boxes, read-only.

**Call transcripts (audio).** The engine commit
[`2c5d9f3`](https://github.com/Fibi66/abaka_takehome/commit/2c5d9f3) added audio objects: a waveform
with a timeline, drawing segments, zoom, playback speed, and Space to play or pause. A later engine
change added **Mark start** and **Mark end** (or `[` and `]`): they mark a segment at the play cursor,
so nobody has to drag, and turns can be marked while the call plays. In the project
commit [`f8bbcc5`](https://github.com/Fibi66/abaka_takehome/commit/f8bbcc5), `dialogues.yaml` holds
six short scripted calls. `npm run make-audio -- projects/call-transcripts` turned them into speech
with two macOS voices and wrote the WAV files, `data/items.yaml` and `data/answer-key.json` (where
each turn really starts and ends). Later, [`e054ecc`](https://github.com/Fibi66/abaka_takehome/commit/e054ecc)
added a transcript for every turn by adding one `perRegion` text control to `project.yaml`. No code
changed. The answer key makes it possible to check work against the real turns: `npm run e2e`
marks the turns of one call with the mouse, some by dragging and some with Mark start and Mark end,
and checks that each lands within 0.05 seconds of the real one (in practice within 0.01).

**LLM answer rating (text), YAML only.**
[`eba3db8`](https://github.com/Fibi66/abaka_takehome/commit/eba3db8) changes two files:
`project.yaml` and `data/items.yaml`, which holds eight questions with model answers of mixed
quality, written for this demo. It changes no engine code and no tests. The definition has two text
objects, three `choice` controls scored 1 to 5, and a required rationale.

## Commands

Run them in the project folder. Only `npm start` installs the dependencies by itself, so on a fresh
clone run `npm start` once (or `npm install`) before the others.

| Command | What it does |
| --- | --- |
| `npm start` | Installs dependencies on the first run, then starts the app (`PORT`, default 3000) |
| `npm run check` | Checks `users.yaml`, every `project.yaml` and every data file, and exits with 1 if anything is wrong. It also warns when a definition no longer matches the tasks it already has. |
| `npm run reset` | Deletes the local database (`storage/app.db`). Stop the server first. |
| `npm test` | Runs the test suite (Vitest) |
| `npm run typecheck` | Type-checks the server, shared and web code |
| `npm run e2e` | Starts a throwaway copy of the app and uses it in Chrome: in the image, audio and code projects, one task goes from assignment through submit, return, fix and pass. Prints every check and exits with 1 if any fails. Needs Google Chrome. |
| `npm run screenshots` | Starts a throwaway copy of the app, puts tasks into different states and saves the images below to `docs/screenshots/`. Needs Google Chrome. |
| `npm run make-audio -- projects/<id>` | Rebuilds the synthetic calls from `dialogues.yaml`. macOS only, and only needed to change the calls. |

## Screenshots

The portal shows Sam's role and what is waiting in each of Sam's projects:

![Portal](docs/screenshots/portal.png)

A worker sees a returned photo with the reviewer's comment and the boxes from the last round:

![Image task returned to the worker](docs/screenshots/image-worker.png)

The reviewer sees the same boxes, read-only, with the checklist:

![Image review](docs/screenshots/image-review.png)

The code project as a worker, and as a reviewer:

![Code task](docs/screenshots/code-worker.png)

![Code review](docs/screenshots/code-review.png)

The admin's overview, one task's full history, and the definition with its JSON Schema:

![Admin overview](docs/screenshots/admin-overview.png)

![Task history](docs/screenshots/task-history.png)

![Definition tab](docs/screenshots/definition.png)

## Architecture

```text
projects/      one folder per project, plus users.yaml
shared/        definition schema, control library, answer schema, API types (used by both sides)
server/        Express app: project loader, task services, routes, SQLite
web/src/       React pages (portal, admin, work, review), object views, controls
scripts/       start, reset, screenshots, make-audio
tests/         Vitest tests
```

- **One process.** Express serves the API, the media files (with range requests, so audio can seek)
  and the React app through Vite's middleware.
- **One source of truth.** The definition schema and the answer checks live in `shared/`. The
  browser, the server and `npm run check` all use them, so they cannot disagree.
- **Control library.** Each control type is one file in `shared/controls/`, which describes its
  options and the shape of its value, plus one component in `web/src/`. A new control type is
  added there once, and every project can use it by name.
- **Five tables.** `items`, `tasks`, `annotations` (one per submitted round), `reviews` and
  `events`. A status change and its event are written in one transaction.
- **Roles on every request.** The server checks the user's role in that project before every read
  and write. Workers only see their own tasks, and reviewers share one queue per project.

## Tests

`npm test` covers definition errors and their positions, the checks on answers (including
per-region values), import, assignment, submitting, review and rework, conflicts between two tabs,
role checks, media files and the JSON Schema export. It also walks every folder in `projects/`: each
definition must load without problems and every item in its data file must be importable, so a new
project is tested without changing the tests. `npm run typecheck` must also pass.

`npm run e2e` uses the real pages in Chrome, against a throwaway copy of the app with its own
database, so your local data is not touched. In each of the image, audio and code projects, the admin
imports the items, creates tasks and assigns two of them. Then one task goes through submit, return
with a comment, fix and pass, done by that project's own worker and reviewer. Along the way it checks
that boxes stay on the photo at three window widths, that a returned audio task comes back with
every segment and its transcript, and that no page logs an error. It takes about 20 seconds, and
it also passes on a fresh clone.

## Limits and assumptions

- **No real sign-in.** Picking a name stands in for accounts and passwords. This is a local demo,
  not something to put on the internet.
- **Users and members live in YAML.** Adding people or changing roles means editing files.
  Tasks of a member who is removed later are not handled.
- **One machine.** One Node process and SQLite. This is sized for tens of projects and about ten
  thousand tasks.
- **Every submission is reviewed by a person.** There is no sampling, no gold tasks, no agreement
  scores between annotators, and no AI pre-review yet.
- **No drafts and no export button.** Work is kept only when it is submitted, and the page asks
  before you leave with unsaved changes. Answers stay in SQLite. The JSON Schema describes their
  format, but there is no export to formats such as COCO.
- Developed and tested on macOS with Chrome. Linux should work. Windows is untested.

## Data and credits

- **Photos:** eight CC0 photos from StockSnap, found through Openverse. Photographers and links are
  in [`projects/street-objects/CREDITS.md`](projects/street-objects/CREDITS.md).
- **Calls:** synthetic speech made with the macOS `say` command from the scripts in
  [`dialogues.yaml`](projects/call-transcripts/dialogues.yaml).
- **Code snippets and model answers:** written for this repo.

No data about real people is used.
