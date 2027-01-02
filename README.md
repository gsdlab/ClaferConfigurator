ClaferConfigurator
==================

##### v0.7.1

An interactive, web-based, configurator for models expressed in [Clafer](http://clafer.org).
The configurator provides a novel approach to configuration (model instantiation), whereby the configurer works with multiple correct configurations at the same time instead of working with a single configuration, making configuration steps, and resolving configuration conflicts.
When working with a single configuration, the configurer is often not aware of the impact of their configuration actions, and when conflicts arise, they have great difficulty resolving the conflicts.
In contrast, in ClaferConfigurator, the configurers always see only correct configurations and can explore them using filtering, ordering, highlighting of the differences, and creating more configurations on demand.
Read more in the paper [Clafer Tools for Product Line Engineering](https://doi.org/10.1145/2499777.2499779).

### Live demo

* [ClaferConfigurator](https://wiselab.uwaterloo.ca/claferconfigurator/), with the wikis [Clafer Model Wiki](https://wiselab.uwaterloo.ca/modelwiki/), [Railway Wiki](https://wiselab.uwaterloo.ca/railwaywiki/), and [Traffic Lights Wiki](https://wiselab.uwaterloo.ca/trafficlightswiki/), whose buttons open their models in the web tools

If the demo is down or you encounter a bug, please email [Michał Antkiewicz](mailto:michal.antkiewicz@uwaterloo.ca).

### Background

See [clafer.org](http://clafer.org).

### Functions

1. Provides a web based GUI for interaction with instance generators.
2. Allows for comparing and analyzing multiple product configurations simultaneously.
3. Facilitates configuration of clafer models.

The solution generators are those of ClaferIDE. `clafersg (auto)` runs `clafersg --repl --useuids --addtypes`, which solves a static model with Choco-solver, or with Z3 if it has reals or doubles; `clafersg (Choco-solver)`, `clafersg (Alloy)` and `clafersg (Z3)` select a backend. All of them show their variants in claferIG's text (`cost$1 -> 3.5`).

Temporal (behavioral) Clafer models are configured by their static configurations: `clafersg (Alloy)` generates their traces of length 1 (`clafersg --backend alloy --repl --tl=1`), each shown as one variant. The other solution generators are disabled for a temporal model. Use ClaferIDE to explore the traces of temporal models.

### Nature

The ClaferConfigurator is a web-based application. Its server side (implemented with `Node.js`) only runs the chosen backend passes back its output.
The client-side is implemented using `JavaScript/HTML` and provides configuration functionality.

Contributors
------------

* Neil Vincent Redman, co-op student Jan-Apr 2013. Main developer.
* [Michał Antkiewicz](https://uwaterloo.ca/waterloo-intelligent-systems-engineering-lab/profiles/michal-antkiewicz). Research Engineer. Requirements, development, architecture, testing, technology transfer.
* [Alexandr Murashkin](https://gsd.uwaterloo.ca/amurashk.html). Developer. Transition to the platform, improvements, multiple backends.
* [Kacper Bąk](https://kacper.me/). Developer. Migration to the Java compiler and solver, browser tests.
* [Eldar Khalilov](https://gsd.uwaterloo.ca/ekhalilov.html). Developer. Upgrade to 0.4.2 (replace XML with JSON, test suites).

### Dependencies for running

* [Java](https://adoptium.net/) 21 or later
* [Clafer Tools](https://wiselab.uwaterloo.ca/clafer-tools-binary-distributions) 0.7.1: `claferc` and `clafersg`
  * can be from the binary distribution
* [Node.js](https://nodejs.org/), tested with v26
* Backends' dependencies must be satisfied. See the backend installation steps below.

### Installation

**Core**

1. Download (`git clone`) [ClaferConfigurator](https://github.com/gsdlab/ClaferConfigurator) to some directory `<target directory>`
2. Go to `<target directory>/ClaferConfigurator` and execute

```
git submodule init
git submodule update
```

This will install the platform.

After switching to another branch or release tag, execute `git submodule update` again.

3. Go to `<target directory>/ClaferConfigurator/Server` and execute

 `npm install`

This will download all the required `Node.js` modules.

4. Install the backends `claferc`, `clafersg` into some location `<bin>` found on `PATH`. The backends in `Server/Backends/backends.json` run them from `PATH`.

The fastest way is to unzip a binary distribution into the folder `<bin>`.

See [Installing Backends](https://github.com/gsdlab/ClaferToolsUICommonPlatform#backends) for detailed steps.

### Settings

1. Make sure the port `8093` is free, or change the value of the key `port` in `Server/config.json`:
`"port" = "8093"` to any free one.

Optional limits and settings in `Server/config.json`:

* `allowedModelURLs`: prefixes of the URLs from which models can be opened with `?claferFileURL=...`, for example the ClaferWiki URL `http://<wiki host>:<wiki port>/clafer/`; opening models from URLs is disabled when the list is empty
* `maxSessions` (default 50): the maximum number of concurrent sessions
* `maxUploadSize` (default 16 MB): the maximum size of a submitted model or instance data
* `uploadsPerMinute` (30), `commandsPerMinute` (300), `pollsPerMinute` (600): rate limits per client IP address
* `trustProxy`: Express's `trust proxy` setting when running behind a reverse proxy (e.g., `"loopback"` or `1`), so that the rate limits apply per client

The environment variables `ALLOWED_MODEL_URLS` (URL prefixes separated by spaces) and `TRUST_PROXY` override `allowedModelURLs` and `trustProxy`, e.g., when running in a container.

All URLs of the tool are relative, so a reverse proxy can serve it under a path, e.g., with Apache: `ProxyPass /claferconfigurator/ http://127.0.0.1:8093/` and `RedirectMatch ^/claferconfigurator$ /claferconfigurator/` (the trailing slash is needed, otherwise the page's URLs would resolve against the server's root).

A model can import other models with `//# OPTIONS --import=...` (Clafer 0.5.4). Since a submitted model may come from anyone, the tool restricts its imports: only `.cfr` files: local files only from the tool's `Examples` folder (`--import=Examples/<file>.cfr`), and URLs only from public addresses and not served as web pages (e.g., `--import=https://example.org/models/design-space.cfr`). A model opened with `?claferFileURL=` imports relative to its URL, so a model next to it on the same server can be imported by its name; a server on a private address (e.g., a wiki on `localhost`) cannot serve imports. The buttons **URL** and **import** next to the example selector copy the selected example's URL (`<tool URL>/Examples/<file>.cfr`) and the line `//# OPTIONS --import=Examples/<file>.cfr`.

2. Make sure `claferc`, `clafersg`, `node`, and `java` are in `PATH` environment variables, so they can be executed without any path prefixes.

3. Running the following commands should produce the following results or later version:

`claferc --version`

> `claferc v0.7.1`

`clafersg --version`

> `clafersg v0.7.1.2027-01-01`

`java -version`

> `openjdk version "21"`

`node -v`

> `v26.11.1`

4. Make sure `uploads` folder is accessible for writing, since temporary files will be stored there.

5. If you use Shell scipts (`.sh`) for running, make sure the scripts have `Execute` permissions.

### Running

* To run the server in a standard mode, execute

`cd <target directory>/ClaferConfigurator/Server/`

`node ClaferConfigurator.js`

* If you use `Node Supervisor` under Linux, you can execute

```sh
cd <target directory>/ClaferConfigurator/Server/commons
chmod +x start.sh
./start.sh
```

Then you can go to any browser and type `http://localhost:[port]/` and open any Clafer file with objectives in it.

### Trying an Example

* Choose `Adaptive Cruise Control Example` example in the dropdown box in the upper-left corner of the tool window.
* Press `Compile` button right in the front of the drop down list.
* Once you see the compilation is complete, go to `Solution Generator` view and press `Run` there (the default backend is `clafersg (auto)`).
* The `Feature and Quality Matrix` view should show the first 10 generated configurations (instances).

### Important: Branches must correspond

All related projects are following the *simultaneous release model*.
Releases are tagged with the same version number in the repositories of all the tools, and the branch `master`
contains the latest release and the changes made since.
When building the tools, check out the same release tag in all the repositories, or `master` in all of them.
The releases are guaranteed to work well together.

Need help?
==========

* Visit [language's website](http://clafer.org).
* Report issues to [issue tracker](https://github.com/gsdlab/ClaferConfigurator/issues)

### Java compiler (0.6.1)

The server uses `claferc` from the Clafer Tools 0.7.1 Java bundle for compilation and its startup version check. Update submodules together with the application and put the tools on `PATH`. For an older Haskell compiler, set `"compiler": "clafer"` in `Server/config.json`.

The `clafersg` backend reads `.cfr` directly, so it requires no generated JavaScript. The Alloy selection also runs `clafersg`, with `--backend alloy --repl`; `claferIG` is no longer required. Existing `alloyIG` selections and compiler scope-strategy forwarding are preserved. This requires Clafer Tools 0.7.0 with JSON instances that have declaration IDs, static Alloy and solver compiler-option support.


### Java server smoke coverage

The smoke suite starts the real Express server, Java compiler and solver, and Chromium browser. It exercises compilation formats, imports and uploads, enumeration, scope changes, reload, variant filtering and downloads, and recovery after invalid or unsatisfiable input. Both Choco-solver and Alloy are exercised, including Alloy's single-state temporal variants. Choco-solver continues to reject temporal input.

Install Java 21+, Node 24+ and Graphviz, and keep the `claferc` and `clafersg` launchers with their companion jars. From `Server`, run `npm ci` and `npx playwright install --with-deps chromium`, then `CLAFER_TOOLS=/path/to/java-tools npm run test:smoke`. `npm test` runs the shared platform tests. CI runs `npm test` on every pull request; the smoke suite runs in the integration CI of the `clafer-tools` repository, with the Java tools at the revision its submodule pointers name.

CI builds a pinned Java toolchain. The server's isolated command path contains tested traps for both legacy executables; any attempt to invoke `clafer` or `claferIG` fails the test. Browser traces, screenshots and server logs are retained for diagnosis. Update the workflow's Java revision deliberately when testing a newer toolchain.

### Instance data compatibility

Generate new instance uploads with `clafersg --json` (add `--moo` for optimal
variants). JSON format 2 carries `declarationUid` separately from the displayed
instance ID, so inherited features and objectives remain associated with the
correct declarations. The updated application also accepts legacy JSON and
legacy instance text. New human-readable short-name text is for display; use
JSON when saving instances for upload.
