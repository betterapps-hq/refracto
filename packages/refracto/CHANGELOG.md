# Change Log - @better-apps/refracto

<!-- This log was last generated on Sat, 02 Jan 2027 20:53:02 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.5.0

Sat, 02 Jan 2027 20:53:02 GMT

### Minor changes

- Accept Azure build notifications asynchronously and upload Storybook assets concurrently. Preserve file types for gzip storage across Azure, GitHub and CLI publishing. (ajcraswell@gmail.com)

## 0.4.0

Sat, 02 Jan 2027 12:02:20 GMT

### Minor changes

- Use managed capture and attach Storybook previews to Azure Repos reviews. (ajcraswell@gmail.com)

## 0.3.0

Sat, 02 Jan 2027 11:10:12 GMT

### Minor changes

- Publish runs, images and Storybooks through the new project API. Upgrade the dashboard and CLI together. (ajcraswell@gmail.com)

### Patches

- Add an Azure Repos review publisher that checks the build and pull request iteration before posting a status and updating one comment. (ajcraswell@gmail.com)
- Show side-by-side screenshot previews and a linked review card in Azure Repos pull requests. (ajcraswell@gmail.com)

## 0.2.2

Sat, 02 Jan 2027 02:29:14 GMT

### Patches

- Check each pull request in its original repository during storage cleanup. (ajcraswell@gmail.com)
- Centralize retention limits for PR reviews, previews and GitHub artifacts. (ajcraswell@gmail.com)
- Use the remote browser for capture settings so managed and GitHub-hosted captures do not need a local Playwright installation. (ajcraswell@gmail.com)
- Read artifact retention overrides from the calling workflow so the composite GitHub Action can start. (ajcraswell@gmail.com)

## 0.2.1

Fri, 01 Jan 2027 21:24:22 GMT

### Patches

- Skip the pull request step when Refracto is set up on the default branch. (ajcraswell@gmail.com)
- Start one dashboard publisher per project and capture attempt, including reruns. (ajcraswell@gmail.com)
- Finish terminal sign-in when you return from GitHub, Google, or email verification. (ajcraswell@gmail.com)

## 0.2.0

Fri, 01 Jan 2027 13:58:05 GMT

### Minor changes

- Store approved baselines in the dashboard and authorize Storybook publishing separately from CI. (ajcraswell@gmail.com)

### Patches

- Show the Refracto banner on the GitHub Action listing and in shared dashboard links. (ajcraswell@gmail.com)

## 0.1.0

Fri, 01 Jan 2027 09:36:37 GMT

### Minor changes

- Keep each step of an interaction test in a run, with what a failed one expected and received, and the accessibility rules that each story passes. (email not defined)
- Show a page that connects someone’s GitHub account to their terminal. (email not defined)
- Show a page where people check the code from their terminal and let it sign in. (email not defined)
- Let the hosted dashboard sign people in from a terminal, with a code that they confirm in the browser. (email not defined)
- Show each step of an interaction test, why a test failed, and the accessibility checks that a story passes. (email not defined)
- See how the latest run stands with `refracto status`, or with `--json` for scripts and agents. (email not defined)
- Give stories the same made-up names and numbers every time when their library starts from the time at which it loads. (email not defined)
- Hold videos still in captures: a video shows its poster, its first frame, or a gray area if it can't be played. (email not defined)
- Let people take their review back in the dashboard, and refuse it once the branch has changed (email not defined)
- Start a run for any branch from the dashboard, and start a failed run again. (email not defined)
- See where a picture changed, why a story failed, and what to fix in `refracto status --json`. (email not defined)
- List every problem of a story in `refracto status --json`, and which ones someone rejected. (email not defined)
- See in `refracto status --json` how old a result is, and when a difference may not come from a change. (email not defined)
- Load small copies of wide pictures in lists, and make the magnifier show more. (email not defined)
- Turn off a part of what holds pictures still, or add your own, with the `stabilizers` setting. Stories can ask `isRefracto()` from `@better-apps/refracto/story` whether they are being captured. (email not defined)
- Add the error codes `branchNotFound`, `notStarted`, and `settingsUnreadable` (email not defined)
- Show how to sign in with GitHub, Google, or a code by email, and say when signing out didn't work. (email not defined)
- Show content that the browser leaves out until someone scrolls to it (`content-visibility: auto`). Pages with a lot of it are also captured much faster. (email not defined)
- Runs follow a project's settings: ignore small changes, call a story flaky after several unstable runs, and let new accessibility issues pass. Change them in the review app, which opens a pull request. (email not defined)
- Let a dashboard save comments, and refuse an approval while a comment blocks it. The app says why someone can't resolve or block, and only promises an email that goes out. (email not defined)
- Search for projects, teams, pull requests, commits, components, and stories, and find what you opened recently. (email not defined)
- Set up new projects on a hosted dashboard. (email not defined)
- Give each project of a repository a comment and statuses of its own on pull requests, when the dashboard has several projects. (email not defined)
- Say how a run went in one column of the list of runs, instead of two that said nearly the same. (email not defined)
- Show lists of runs without reading the results of each run. A run store also takes `after`, to find only newer runs. (email not defined)
- Each run can have its own Storybook, so "Open in Storybook" works for every run in a hosted dashboard. (email not defined)
- `runsIn` can list the versions of the newest runs, which tells whether any has changed without reading one. (email not defined)
- Load a review in parts, and approve everything that is ready at once (email not defined)
- Let a run have several reviewers. Approvals only count once every required one has approved, and everyone decides for themselves until then. (email not defined)
- The server says why it refuses a decision, and accessibility issues can be ignored before the picture is approved. (email not defined)
- Stop asking for a review of a run once a newer run of its branch has results, and keep the decisions that weren't sent yet. (email not defined)
- Show the guests of a project in its settings, and invite them there. (email not defined)
- Show the names of projects and teams in full, and let the list of projects take in new runs by itself (email not defined)
- Add a page with the projects of each team, their newest pictures, and what each one needs. (email not defined)
- Name people who can approve to someone who can only look. (email not defined)
- Show a project's name, folder, and who can open it in its settings. (email not defined)
- Say "organization" instead of "company" in the app, the docs, and the names in code. (email not defined)
- The `refracto` command is in its own package, `@better-apps/refracto-cli`. Install both in a project. (email not defined)
- Capture a story on the screen that it chooses in Storybook with the global `viewport`, such as a phone. (email not defined)
- Load nearby stories and pictures as you scroll through large reviews, Library and Accessibility. Search the whole run and see approved and rejected stories in review order (email not defined)
- Open every project from the Projects page, and show who is signed in there. (email not defined)
- Add the workflow of a new project in a pull request, with one click. (email not defined)
- Show everyone in an organization, change their roles and teams, and invite several people or guests at once. (email not defined)
- Show an organization's name, its email domains, and what new people can do in the settings. (email not defined)
- Show an organization's teams, who is in each one, and which projects they can open. (email not defined)
- List notifications behind a bell at the top right, instead of an inbox page. (email not defined)
- Capture only the stories that can have changed, with `--only-changed` and in pull requests. (email not defined)
- Capture only the stories you name with `refracto run <stories>`, and see the pictures of those that pass. (email not defined)
- Set up an organization after the first sign-in. (email not defined)
- Add the page for a new project, where people choose a repository and its Storybook. (email not defined)
- Call a run on main by the title of the pull request that was merged. (email not defined)
- Show what is left to set up after the first pictures are approved, until the check is required. (email not defined)
- Join, save, and report a run of several machines without having all of its results in memory. A reporter of your own now gets the run in slices. (email not defined)
- Ignore content that changes by itself: nothing in an element with data-refracto-ignore or the class refracto-ignore counts as a change. (email not defined)
- Keep capture traces and cached stories on disk for large runs. Send farm tasks in batches and use the same Refracto version on all machines in a CI run (email not defined)
- Let admins rename a project and choose who can open it on a hosted dashboard. (email not defined)
- Ignore accessibility issues in the terminal with `refracto ignore`, which needs a reason. `refracto reject` rejects them together with the images. (email not defined)
- Mark a story as flaky, so that a changed picture or a failure in it doesn't block the merge. (email not defined)
- Publish the Storybooks of forks with `takesForks`, for dashboards that give each run an address of its own. (email not defined)
- Show the names of runs, stories, components, repositories, and branches in full in every list and on every card (email not defined)
- Capture only the stories that can have changed in any Storybook that Vite, webpack, or Rspack built, such as those of Next.js, Angular, and Rsbuild. (email not defined)
- Approve the first pictures of a project at once, also when some stories already fail. (email not defined)
- First release: visual review of a Storybook in pull requests, without any cloud storage. (email not defined)
- Follow the first run of a new project. (email not defined)
- Get the pictures of a pull request from GitHub with `refracto status --run <number>`. A run now saves the approved picture of each story that needs a review with its results. (email not defined)
- Find runs by branch, author, state, commit, or pull request, page by page, and save the pull request with each run. (email not defined)
- Let admins delete a project together with its runs and pictures on a hosted dashboard. (email not defined)
- Compare any two pictures with `refracto diff`, and save what changed in red. (email not defined)
- Let an organization prove its email domains, and let everyone with an address there join. (email not defined)
- Open the Storybook from the pull request and the dashboard while pictures are still being taken. (email not defined)
- Create projects from a hosted dashboard. (email not defined)
- Publish through the dashboard with GitHub identity and choose GitHub runners or a remote capture farm. (email not defined)
- Decide on every screenshot that changed instead of on whole stories, and open a review straight on the comparison. (email not defined)
- Show the connected GitHub account in the settings, where people can change or disconnect it. (email not defined)
- Add the error code componentNotFound for the command line. (email not defined)
- Open the Library, the Accessibility page, a component, and the search by reading one run instead of the newest 30. The history of a component and the weekly number of issues now go back further than those runs. (email not defined)
- Ask people who sign in with GitHub right away whether Refracto may save their approvals, and say in the approval dialog why it needs their permission. (email not defined)
- Offer to connect GitHub when a review needs it, and send the review by itself afterwards. (email not defined)
- Find every command with `refracto`, approve with `refracto approve`, and use every command from a script or an agent with `--json`. Commands for workflows are in `refracto ci`. (email not defined)
- Approved pictures have a file for each component, so approvals stay quick in large projects and rarely conflict. The old single file isn't read anymore. (email not defined)
- Capture on a farm: many machines in your own cloud share a run, and get ready while the Storybook is built. (email not defined)
- Process captured results and write CI parts in batches. Update the CLI together with the project package (email not defined)
- A run tells the command line which project it is about, how many stories and modes it has, and each story as soon as it is captured. (email not defined)
- Choose browsers for a project or a single mode and review each browser’s screenshots separately. (email not defined)
- Give the title of the review to do first the whole width of its card, and leave out the progress bar. (email not defined)
- Set up a new project with the workflow that takes its pictures. (email not defined)
- Capture any finished Storybook, whatever built it, such as webpack or Rsbuild. (email not defined)
- Build the Storybook with the project's own script and package manager: pnpm, npm, Yarn, or Bun. `buildScript` names the script, `refracto ci build` only builds, and the settings `builder` and `packageManager` are gone. (email not defined)

### Patches

- Publish the GitHub Action and reusable workflows with the npm package version. (ajcraswell@gmail.com)
- Publish the Refracto Visual Testing Action and accept a prebuilt Storybook directory or artifact in both GitHub integrations. (ajcraswell@gmail.com)
- Capture fewer unchanged stories in projects with webpack. (email not defined)
- Leave out unchanged stories that load files from other websites through a service worker, such as the one of Mock Service Worker. (email not defined)
- A run says when a test was still running as its story ran out of time, so a test that passed before that counts as passed. (email not defined)
- Join parts from a newer version of Refracto, without the fields that this version doesn't know. (email not defined)
- Leave out unchanged stories in a webpack or Rspack build that still has a module that no code uses anymore. Before, one such module made Refracto capture every story. (email not defined)
- Show the first frame of a video on a page that is slow to draw, instead of sometimes an old one. (email not defined)
- Hide the name of Storybook's test runner from stories, so that they look the way people see them. (email not defined)
- Say that a taken folder may be a project that you can't open, instead of naming another organization. (email not defined)
- Take pictures of stories that are larger than their window without the page noticing. (email not defined)
- Add error codes for teams and people (email not defined)
- Get the results of a farm run at once when an answer gets stuck on its way. It could take 15 seconds longer before. (email not defined)
- Warn when a website answers too late, so that a picture is missing a file. (email not defined)
- Ignore differences in color that are too small to see. (email not defined)
- Add machines sooner when a small run on a farm gets slow ones (email not defined)
- Show a wall of components beside the ways to sign in. (email not defined)
- Finish farm runs sooner when two machines are slow with the same story. Up to four free machines try it. (email not defined)
- Serve the Storybook at the same address in every run, so that a story that shows its address no longer looks changed. (email not defined)
- Show every story on the last page of large reviews and reopen screenshots when you undo ignoring their last accessibility issue. (email not defined)
- A run is saved in small files that runs share, and a decision only reads and saves what it is about. Runs in the format before aren’t read anymore (email not defined)
- Use the farm again right after GitHub didn't answer, instead of failing for four minutes. Without a key, the error on your own computer now only asks for the key. (email not defined)
- Everything in the dashboard that leads to another page is a link now, so it opens in a new tab with a middle click, its address can be copied, and screen readers announce it as a link (email not defined)
- Give Chromium up to three seconds to recover when it refuses a picture on a busy machine. (email not defined)
- Leave out unchanged stories when webpack or Rspack only gives their files other numbers. (email not defined)
- Approve thousands of pictures in a moment, and open runs without accessibility checks faster. (email not defined)
- The server reads runs in slices for every page, list, and search, and writes long answers bit by bit (email not defined)
- Open a review in the hosted dashboard without reading every picture first. (email not defined)
- Report a story whose page hangs after its picture was taken, instead of waiting for it forever. (email not defined)
- Say that someone needs an invitation when they sign in without an account and nobody can make one by themselves (email not defined)
- Open runs and components in a new tab with a middle click, show every run's status in the same way, and show no scrollbar below the note of a review. (email not defined)
- Keep the run's menu, comments button, and reviewers open while a run loads, and show the loading buttons where they stay. (email not defined)
- Keep to the time limit on a farm when most pictures are new. Machines capture more stories at once while they wait for each to settle. (email not defined)
- Leave out stories with the newest webpack, too, which writes its files in another way for newer browsers. (email not defined)
- Finish a run on a farm when a machine stops while it asks for work. Its stories could go back to that same machine. (email not defined)
- Fix failed stories on a farm for projects with much code. A machine only opens more pages once it has measured that it has room for them. (email not defined)
- Show the name that each mode has in the config, instead of its theme. (email not defined)
- Wait for charts, counters, and timers of up to one second, and hold moving images still. (email not defined)
- Use the Functional Source License (FSL-1.1-MIT) instead of the MIT license. Using, changing, and hosting it stays free. (email not defined)
- Look up everything that the list of runs needs at the same time, and read only the started runs that can still take pictures (email not defined)
- Get everything ready that appears on a busy page before its first picture is taken, so that fewer stories need a second capture. (email not defined)
- Open runs with many changes quickly in the hosted dashboard, also after `refracto run` and when approved pictures are missing. (email not defined)
- Report a story as failed when a part of it loads late and then breaks, instead of saving Storybook's error as its picture. (email not defined)
- Get enough machines from a farm for apps that take long to start, and for runs that turn out much larger than expected. They no longer take minutes. (email not defined)
- Leave out unaffected stories in more webpack and Rspack builds that have files which nothing loads. (email not defined)
- Add the error code `invitationEnded` (email not defined)
- Let someone without an account sign in with their invitation. (email not defined)
- Capture apps with code files above 3 MB up to five times faster on Linux, because pages keep that code from story to story. (email not defined)
- Show red stripes in a comparison where a story ignores an element. An ignored element that makes the page longer, or that has a forced opacity, no longer counts as a change. (email not defined)
- Name the right package for `refracto init` on the page that sets up a project. (email not defined)
- Let a server hide the address of whoever wrote or reviewed a run, and still tell people apart. (email not defined)
- Say that only guests who already have an account can't be invited yet, instead of all guests. (email not defined)
- Know who you are in a team by your email address, so you can leave it or make one on a hosted dashboard. (email not defined)
- Give the first story of each page more time, because it also starts the code of the whole Storybook. Large apps no longer fail on a busy machine. (email not defined)
- Keep the clock still until the story is drawn, so that a story that shows the current time down to the millisecond looks the same in every picture. (email not defined)
- Leave out more unchanged stories that share a picture from a website that chooses its format for each browser. (email not defined)
- Leave out more unchanged stories that share a font or picture from another website. (email not defined)
- Capture any project on a farm in time: it measures how the project and the cloud behave instead of using fixed numbers. (email not defined)
- Give a farm the stories of a large Storybook seconds sooner, and stop only a few machines when a story stops each one that captures it. (email not defined)
- Compare pictures about three times as fast, and take less time to find the stories that can have changed. (email not defined)
- The list of runs only reads the started runs that have no results yet, and Accessibility asks for all of its weeks at once (email not defined)
- Leave out unaffected stories in Storybooks for Next.js that webpack built, instead of capturing every story. (email not defined)
- Keep a farm machine's browser open when its warm-up breaks off. Before, the machine could lose it in the middle of a story. (email not defined)
- Compare the price with Chromatic's for public code too, and leave the templates of generators out of the list of Storybooks. (email not defined)
- Capture stories that leave a fake clock on, instead of failing them because their fonts or images didn't load. (email not defined)
- Use fewer machines on a farm: it expects the next run to be as fast as the last one, instead of learning that over several runs. (email not defined)
- Save runs of up to about 1,250 stories in the dashboard, and say how large a refused one is (email not defined)
- Decisions about a run read its results in slices, and an approval of any size reaches GitHub as one commit in little memory (email not defined)
- Free the address of a farm machine's warm-up when the machine can't use it, so that the Storybook of this run can have the same one. (email not defined)
- Stop asking for a review once a pull request is merged or closed, leave replaced runs out of the list, and show pictures for runs without changes. (email not defined)
- Save runs with a short line for each changed story and with counts of what is open, approved, and rejected. An approval then only reads the pages that it changes, however large the run is. Runs from before this version no longer show (email not defined)
- Let a farm start with the stories that surely changed while other websites are still asked for their files, and replace a machine that hangs. (email not defined)
- Open the review only from the buttons of the pull request comment. (email not defined)
- Find the script that builds the Storybook by what it runs, too, such as `storybook:build`. (email not defined)
- Point the arrows for accessibility issues up and down like in a review, and give the filters in the library Fluent's normal shape (email not defined)
- Add instructions that let an AI agent check its own visual changes. (email not defined)
