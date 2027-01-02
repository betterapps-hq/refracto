# Change Log - @better-apps/refracto-cli

<!-- This log was last generated on Sat, 02 Jan 2027 21:01:40 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.5.0

Sat, 02 Jan 2027 21:01:40 GMT

### Minor changes

- Publish Storybook assets with their media types so the dashboard can compress them. (ajcraswell@gmail.com)

## 0.4.0

Sat, 02 Jan 2027 12:02:20 GMT

### Minor changes

- Detect Azure Repos and generate an Azure Pipelines workflow during init. (ajcraswell@gmail.com)
- Bump @better-apps/refracto to v0.4.0

## 0.3.0

Sat, 02 Jan 2027 11:10:12 GMT

### Minor changes

- Use the new project API for Storybook uploads, reviews and project commands. Requires the matching dashboard. (ajcraswell@gmail.com)
- Bump @better-apps/refracto to v0.3.0

## 0.2.2

Sat, 02 Jan 2027 02:29:14 GMT

### Patches

- Provide artifact retention settings to the GitHub Action and reusable workflow. (ajcraswell@gmail.com)
- Name the managed job Refracto review so it can be required before merging. (ajcraswell@gmail.com)
- Bump @better-apps/refracto to v0.2.2
- Bump @better-apps/refracto-container to v0.1.3

## 0.2.1

Fri, 01 Jan 2027 21:24:22 GMT

### Patches

- Generate a publishing workflow that starts once per project on the first capture and when a rerun finishes. (ajcraswell@gmail.com)
- Bump @better-apps/refracto to v0.2.1
- Bump @better-apps/refracto-container to v0.1.2

## 0.2.0

Fri, 01 Jan 2027 13:58:05 GMT

### Minor changes

- Set up managed or self-hosted projects by ID and publish Storybook with a login or project token. (ajcraswell@gmail.com)
- Bump @better-apps/refracto to v0.2.0
- Bump @better-apps/refracto-container to v0.1.1

## 0.1.0

Fri, 01 Jan 2027 09:36:37 GMT

### Minor changes

- Add `refracto approve --undo` to take a review back (email not defined)
- `refracto show <story>` shows everything about one story of the newest run: its pictures, how much each mode changed, its test, and its accessibility issues. In a large picture, `--area` goes to the next change. `refracto open <story>` opens the story in the review app. (email not defined)
- Choose where to process screenshots during init. The default is Refracto’s worker farm. Use --capture-on for unattended setup. (email not defined)
- Add `refracto runs start`, `runs again`, and `settings`, and list the runs that stopped (email not defined)
- `refracto status` and `refracto run` show the pictures of the stories in the terminal, as well as it can. `status --all` lists every story that needs something, and `REFRACTO_PICTURES=off` turns the pictures off. (email not defined)
- Add `refracto teams` and `refracto people` (email not defined)
- List, add, and remove the reviewers of a run with `refracto reviewers`, and say whom an approved run still waits for. Long titles, names, and details go on in the next line instead of being cut. (email not defined)
- Add refracto runs, which lists the runs in the dashboard, and let refracto status --run take any of them. (email not defined)
- `refracto show --run 142` shows a story of a run in the dashboard, and `refracto pictures` saves the pictures of any run as files. (email not defined)
- Add `refracto organizations` and `refracto domains`, which create, join, and change an organization (email not defined)
- Add `refracto projects`, which lists, creates, sets up, changes, and deletes projects (email not defined)
- `refracto review` shows the approved and the new picture next to each other in the terminal, and takes single keys: `A` approves, `R` rejects, `D` shows the difference, and the arrows go back and on. (email not defined)
- List notifications, open them, and mark them as read with `refracto notifications`. (email not defined)
- `refracto open --run 142` opens a run in the dashboard, or a story in it. With `--storybook`, it opens the Storybook of the run. `refracto --version` prints the version. (email not defined)
- Add Refracto to a repository with `refracto init`: its packages, its settings, and the workflow for GitHub. (email not defined)
- Opens the list of commands with the logo, in terminals that can show it. (email not defined)
- Sign in to the dashboard with `refracto login`, see who is signed in with `whoami`, and sign out with `logout`. Problems now say what happened, what it means, and what to run. (email not defined)
- Add refracto accessibility, refracto components, and refracto search, which read the project in the dashboard. (email not defined)
- Approve, reject, and ignore with `--run` decide on a run in the dashboard, and `refracto flaky` marks stories as flaky. (email not defined)
- Adds the `refracto` command as a small package of its own. In a project, it uses the Refracto that is installed there. (email not defined)
- In a project of the dashboard, `refracto` shows which runs need a review, once you are signed in. (email not defined)
- Load interactive review questions on demand and keep only nearby pictures in memory (email not defined)
- Print runs, merged parts and local status in batches while preserving story order in JSON. Update the project package together with the CLI (email not defined)
- Read, write, answer, and resolve comments with `refracto comments`, and let guests find people with `refracto people --find`. (email not defined)
- Add refracto connect, which connects your GitHub account so you can approve from the terminal. (email not defined)
- Bump @better-apps/refracto to v0.1.0
- Bump @better-apps/refracto-container to v0.1.0

### Patches

- Use Clack for interactive setup and recommend Refracto’s managed cloud. (ajcraswell@gmail.com)
- Generate a GitHub Action step for managed capture and the reusable workflow for GitHub runners and self-hosted farms. (ajcraswell@gmail.com)
- A decision in the terminal works with runs that come in slices (email not defined)
- On Windows, `refracto connect` and `refracto notifications open` open the page instead of the Documents folder. Only web addresses open in the browser. (email not defined)
- Show when Refracto is waiting for capture browsers to close. (email not defined)
