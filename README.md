# Cubing Algorithm Manager (3x3)

A small app that runs on your own computer for keeping **your own** 3x3 algorithms:
F2L, Advanced F2L, Four-Sided F2L, OLL, PLL, ZBLL, and any other set you add.

- Organise algorithms into **sets → groups → cases**, with as many **alternative algorithms** per case as you like.
- Mark one **main alg** (★) per case, and see all your main algs together on one page (printable).
- **Case diagrams are drawn automatically** from the algorithm (3D-style view for F2L, top view for OLL/PLL/ZBLL).
  F2L diagrams can be turned to show any of the four slots.
- Each alternative is **checked automatically**: you see "✓ solves case" or "⚠ different case?", which catches typos.
- **Import** from CSV, JSON, pasted text, or a web address. **Export** to JSON (full backup) or CSV (spreadsheets).
- Everything is stored in one file on your computer (`data/algorithms.json`), with automatic backups.

![F2L set page](docs/screenshot-f2l.png)
![My main algs page](docs/screenshot-main-algs.png)

It looks like a website, but it runs completely on your Mac: a tiny program (written in Python) runs in the
background and your web browser shows the pages. No internet connection is needed, except when you import from a
web address. **There is nothing extra to install besides Python itself.**

---

## Install and run on a Mac (step by step)

You only need to do steps 1 to 3 once.

### Step 1: Make sure Python 3 is installed

1. Open the **Terminal** app (press `⌘ Cmd + Space`, type `Terminal`, press Enter).
2. Type this and press Enter:

   ```bash
   python3 --version
   ```

3. - If you see something like `Python 3.9.6` or higher, you're done with this step.
   - If a window pops up asking to install the **command line developer tools**, click **Install**, wait for it to
     finish, then run `python3 --version` again.
   - Or install the latest Python from <https://www.python.org/downloads/macos/> (download, open the `.pkg`, click
     through the installer). After installing, open **Applications → Python 3.x** and double-click
     **Install Certificates.command** once (this lets the web importer open secure websites).

### Step 2: Download this app

Either:

- **Download as ZIP**: on the GitHub page click the green **Code** button → **Download ZIP**, then double-click the
  ZIP in your Downloads folder to unpack it. Move the folder somewhere you'll keep it, e.g. your **Documents** folder.
- **Or with git** (if you use it): `git clone <repository-url>`

### Step 3 (optional but recommended): Create a Python virtual environment

A virtual environment ("venv") is a private copy of Python just for this app, so it never mixes with anything
else on your Mac. The app needs no extra packages, so this is optional, but it's good practice.

In Terminal, go to the app folder and create the venv (only once):

```bash
cd ~/Documents/cubing-alg-manager     # the folder where you put the app
python3 -m venv .venv
```

This creates a hidden folder called `.venv` inside the app folder. `start.command` uses it automatically when
it exists. To use it yourself in Terminal, **activate** it first:

```bash
source .venv/bin/activate      # your prompt now starts with (.venv)
python app.py                  # start the app
deactivate                     # (later) leave the venv
```

To remove the venv, just delete the `.venv` folder.

### Step 4: Start the app

**Option A: from Terminal (always works)**

```bash
cd ~/Documents/cubing-alg-manager     # the folder where you put the app
source .venv/bin/activate             # only if you made a venv in Step 3
python3 app.py
```

**Option B: double-click `start.command`**

macOS blocks files downloaded from the internet that aren't from a registered Apple developer, so the first
time you'll likely see **"start.command" cannot be verified** (or "can't be opened"). Click **Done/Cancel**,
then use **one** of these fixes (you only need to do it once):

1. **System Settings:** open **System Settings → Privacy & Security**, scroll down to the message about
   `start.command`, click **Open Anyway**, enter your password, then **Open**.
2. **Right-click:** in Finder, right-click (or Control-click) `start.command` → **Open** → **Open**.
   (On macOS 15 Sequoia and newer this no longer works; use 1 or 3.)
3. **Terminal:** remove the "downloaded from the internet" mark from the app folder:

   ```bash
   cd ~/Documents/cubing-alg-manager
   xattr -dr com.apple.quarantine .
   ```

After that, double-clicking `start.command` opens a Terminal window and starts the app.

If double-clicking says you don't have permission, run `chmod +x start.command` in the app folder once.

**Either way**, your browser opens at **http://localhost:8765**. If it doesn't, open that address yourself.

A Terminal window stays open while the app runs. **To stop the app**, click that window and press `Ctrl + C`,
or just close it. Your data is already saved; there is no "save" button to remember.

---

## Using the app

### Add a case and algorithms

1. Click a set on the left (for example **F2L**), then **+ Add case**.
2. Give it a **name** (e.g. `F2L 12`), optionally a **group** (e.g. `Corner in slot`), and its first algorithm.
3. On the case page, type more algorithms in **Add an algorithm**. While you type, the app tells you if the
   notation is valid and whether the algorithm solves the case in the picture.
4. Click the ☆ next to an algorithm to make it your **main alg** (★). Only one per case.
5. Use ↑ ↓ to reorder, ✎ to edit (algorithm, tags, notes), 🗑 to delete, ⧉ to copy.

**Notation**: `R U R' U'`, `R2`, `U2'`, wide moves `r` or `Rw`, slices `M E S`, rotations `x y z`, and brackets
`(R U R')` are all understood. Spaces are optional.

**How the picture is made**: the app takes your main algorithm (or the first one if you have no main yet), runs it
backwards on a solved cube, and draws the result. If you'd rather fix the picture yourself, enter **Setup moves**
under **Edit case** (moves that create the case from a solved cube); the picture then uses those.
For F2L sets, the **FR / FL / BL / BR** buttons turn the picture so the chosen slot faces you, which is handy for
four-sided F2L.

### My main algs

**★ My main algs** on the left shows every case that has a main alg, grouped by set and group. You can filter by
set, **Copy as text** (to paste into notes), or **Print** it as a cheat sheet.

### Sets and groups

- **+ New set** (left side) adds any set you like, e.g. COLL or Winter Variation. Choose its **diagram style**:
  F2L (3D view), OLL (top view, yellow only), or Last layer (top view, full colours).
- **Edit set** renames or deletes a set.
- Groups are just a text field on each case; cases with the same group are shown together, and the chips at the
  top of a set page filter by group. Search (top bar) looks through names, groups, algorithms, tags and notes.

### Import

Go to **Import** on the left. There are three ways in; all of them show a **preview table first**, where you can
fix the set, group and case names, untick rows you don't want, and then click **Import**. Nothing is added until
you do. New sets and cases are created automatically, and algorithms you already have are skipped.

1. **File (CSV / JSON)**
   - **CSV** (from Excel, Numbers or Google Sheets: *File → Export/Download → CSV*). The first row should be a header.
     Recognised columns (any order, only `alg` is required):

     | column | meaning | example |
     |---|---|---|
     | `set` | algorithm set | `F2L` |
     | `group` | group inside the set | `Basic inserts` |
     | `case` | case name; rows with the same name become alternatives of one case | `F2L 1` |
     | `alg` | the algorithm | `U R U' R'` |
     | `main` | `yes` to make it the main alg | `yes` |
     | `tags` | comma separated tags | `one-handed, fast` |
     | `notes` | a note | `from the back` |
     | `setup` | setup moves for the diagram | |

     See [`examples/example.csv`](examples/example.csv), or click **Download a CSV template** in the app.
   - **JSON** exported from this app (yours, or one a friend shares) can be imported to merge it into your database.
2. **Paste text**: paste lines such as `F2L 3: U' R U R'`, or a case name on its own line followed by its
   algorithms. Anything that isn't an algorithm is ignored.
3. **Web address**: the app downloads the page **on your computer** and lists everything that looks like an
   algorithm, using nearby headings (like `F2L 12`) as case names. Web pages are all built differently, so always
   check the preview. If a site builds its pages with scripts or blocks downloads, nothing will be found; then
   select the algorithms on the page, copy them, and use **Paste text** instead. Please respect each website's
   terms of use. Imported algorithms stay on your computer.

### Export and backups

**Export & backups** on the left gives you:

- **Download JSON**: a full copy of everything (can be imported back).
- **Download CSV**: opens in Excel / Numbers / Google Sheets.

Your data lives in `data/algorithms.json` inside the app folder. Every change also keeps the previous version in
`data/backups/` (only the last 3 are kept; to change that number, edit `MAX_BACKUPS` near the top of `algmanager/store.py`). To restore one: stop the app, copy the backup over `data/algorithms.json`, start
the app again.

**Moving to a new version of the app**: copy your `data` folder into the new app folder (or export JSON from the
old one and import it into the new one).

---

## Options

```bash
python3 app.py --port 9000            # use another port if 8765 is busy (it also tries the next ports automatically)
python3 app.py --no-browser           # don't open the browser automatically
python3 app.py --data ~/my-algs.json  # keep your database somewhere else, e.g. in iCloud Drive or Dropbox
```

Colours: the diagrams use yellow on top and green in front. To change the colour scheme, edit `COLORS` at the top
of `static/cube.js`.

---

## Publishing and updating this app on GitHub (beginner guide)

This part is for whoever hosts the project on GitHub. Your personal algorithms are **never** uploaded: the
`.gitignore` file tells git to skip `data/algorithms.json`, backups, the `.venv` folder, caches and Mac files.

> **Hidden files:** `.gitignore` starts with a dot, so Finder hides it. Press `⌘ Cmd + Shift + .` in Finder to
> show hidden files (press again to hide them).

### 1. Create a GitHub account and an empty repository

1. Sign up or sign in at <https://github.com>.
2. Click **+** (top right) → **New repository**.
3. **Repository name**: e.g. `cubing-alg-manager`. **Description**: e.g. "Local app to manage your 3x3 algorithms".
4. Choose **Public** (so the community can use it).
5. **Do not** tick "Add a README", ".gitignore" or "license": this project already has them.
6. Click **Create repository**. Keep the page open; it shows your repository address, like
   `https://github.com/<your-username>/cubing-alg-manager.git`.

### 2. Upload the files the first time

Pick **one** of these three ways. **A or B is recommended** because they respect `.gitignore` automatically.

#### A. GitHub Desktop (easiest, no typing)

1. Download and install **GitHub Desktop** from <https://desktop.github.com> and sign in with your GitHub account.
2. **File → Add Local Repository…** → choose the `cubing-alg-manager` folder.
3. It says the folder is not a git repository yet: click **create a repository** → **Create Repository**
   (leave "Git ignore" as None; the project already has one).
4. Check the list of files on the left: you should **not** see `data/algorithms.json`, `.venv` or `.DS_Store`.
5. Click **Publish repository**. Untick **Keep this code private** if you want it public, then **Publish**.

   (If you already created the empty repository in step 1, GitHub Desktop may say the name is taken. Either
   delete that empty repository on GitHub first, or use option B.)

#### B. Terminal with git

1. Check git is installed: `git --version` (if a window asks to install developer tools, click **Install**).
2. Tell git who you are (once per computer; use your GitHub name and the email of your GitHub account,
   or GitHub's private "noreply" email from <https://github.com/settings/emails>):

   ```bash
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"
   ```

3. In the app folder, create the repository and make the first commit (a "commit" is a saved snapshot):

   ```bash
   cd ~/Documents/cubing-alg-manager
   git init
   git branch -M main
   git add .
   git status          # check: data/algorithms.json, .venv and .DS_Store must NOT be listed
   git commit -m "First version"
   ```

4. Connect it to GitHub and upload ("push"). Use the address from step 1:

   ```bash
   git remote add origin https://github.com/<your-username>/cubing-alg-manager.git
   git push -u origin main
   ```

   When asked for a password, GitHub needs a **personal access token**, not your account password:
   create one at <https://github.com/settings/tokens> (**Generate new token (classic)**, tick **repo**), and paste
   it as the password. Easier alternative: install the GitHub CLI (`brew install gh`), run `gh auth login`
   once, and git will use it.

#### C. Upload through the website (drag and drop)

The website **ignores `.gitignore`**, so you must choose the files yourself.

1. On your empty repository page click **uploading an existing file**.
2. Drag in these items from the app folder: `algmanager`, `static`, `tests`, `examples`, `docs`, `app.py`,
   `start.command`, `README.md`, `LICENSE`, and `.gitignore` (show hidden files first, see above).
3. From the `data` folder, upload **only** `data/README.md` (drag the whole `data` folder only if it contains
   nothing else). **Never** upload `data/algorithms.json`, `data/backups` or `.venv`.
4. Write a short message like "First version" and click **Commit changes**.

### 3. Upload changes later

- **GitHub Desktop:** changed files appear in the left list. Type a short summary (e.g. "Fix typo in README"),
  click **Commit to main**, then **Push origin**.
- **Terminal:**

  ```bash
  cd ~/Documents/cubing-alg-manager
  git status                         # see what changed
  git add .
  git commit -m "Describe what you changed"
  git push
  ```

- **Website:** open the file on GitHub, click the ✏️ pencil icon, edit, then **Commit changes**; or use
  **Add file → Upload files** to replace files.

To get changes other people made (for example after you merged a pull request): GitHub Desktop
**Fetch origin → Pull origin**, or in Terminal `git pull`.

### 4. Make it easy for others to find

On the repository page, click the ⚙️ next to **About** (right side): add a description, and topics such as
`rubiks-cube`, `speedcubing`, `cubing`, `algorithms`, `f2l`. Optionally add a release: **Releases → Create a new
release**, tag `v1.0.0`, **Publish**. GitHub automatically attaches a ZIP that people can download.

### 5. How other people use it

- **Download:** on the repository page, **Code → Download ZIP**, unzip, then follow
  [Install and run on a Mac](#install-and-run-on-a-mac-step-by-step) above.
- **Or clone with git:**

  ```bash
  git clone https://github.com/<your-username>/cubing-alg-manager.git
  cd cubing-alg-manager
  python3 app.py
  ```

  Later, `git pull` in that folder gets the newest version. Their own algorithms stay in their `data` folder and
  are not touched by updates.
- **Share algorithms with friends:** use **Export → Download JSON** (or CSV) and send the file; they use
  **Import** to merge it into their own collection.

### 6. How people can contribute

- **Report a bug or suggest an idea:** open the **Issues** tab → **New issue**. Describe what you did, what you
  expected and what happened (a screenshot helps).
- **Change code:**
  1. Click **Fork** (top right) to make your own copy of the repository.
  2. Clone your fork, create a branch (`git checkout -b my-change`), make the change, and run the tests (below).
  3. Commit, push to your fork (`git push -u origin my-change`), then on GitHub click **Compare & pull request**.
  4. The maintainer reviews it and, if it looks good, clicks **Merge pull request**.
- **As the maintainer:** you can protect your work under **Settings → Branches** (require a pull request before
  merging into `main`), and review pull requests under the **Pull requests** tab.

---

## For developers

The app has no dependencies beyond Python 3.8+ (standard library only) and plain HTML/CSS/JavaScript; there is no
build step.

```
app.py                     start the app
algmanager/server.py       local web server + JSON API
algmanager/store.py        the database (JSON file), sets/cases/algs, import merge, backups
algmanager/importers.py    CSV / JSON / text / HTML parsing and CSV export
algmanager/notation.py     notation parsing on the server
static/index.html          the page
static/app.js              the interface
static/cube.js             cube simulator, alg checking and SVG diagrams
static/style.css           styles
examples/                  example import files
tests/                     tests
```

Run the tests:

```bash
python3 -m unittest discover tests   # server, database, importers
node tests/test_cube.js              # cube engine (needs Node.js)
```

**Data and licensing**: this repository contains only code and a few tiny example files. Please don't commit
algorithm databases copied from other websites; personal data in `data/` is ignored by git on purpose.

Licensed under the [MIT License](LICENSE).
