##### ClaferConfigurator Version 0.7.1, Unreleased

Minor release with Clafer 0.7.1.

* The solver is called by its project name, [Choco-solver](https://choco-solver.org/), instead of "Choco", in the list of backends, the help and the README.

* README: the current version and its requirements (Java 21, `claferc`), the contributors, release tags instead of the former branch `develop`, and working links.

* The default branch is now `main` instead of `master`.

##### ClaferConfigurator Version 0.7.0, Dec 31, 2026

Minor release with Clafer 0.7.0.

* Use structured instance output for feature and quality lookup, keeping declaration IDs separate from the new qualified instance names. One-state temporal configurations use the same metadata, and legacy saved instances remain readable. Requires the coordinated solver and shared web platform updates for [chocosolver#152](https://github.com/gsdlab/chocosolver/issues/152).

##### ClaferConfigurator Version 0.6.1, Dec 22, 2026

Minor release with Clafer 0.6.1.

* The solution generators are those of ClaferIDE: `clafersg (auto)`, which chooses Choco for static models and Z3 for static models with reals or doubles, and `clafersg (Choco)`, `clafersg (Alloy)` and `clafersg (Z3)`, which select a backend. A temporal model is configured with `clafersg (Alloy)` only, so the others are disabled for it. The "Instance Generator" window is now "Solution Generator", and running it names the chosen one, e.g., `ClaferConfigurator> Running clafersg (auto)...`.
* A model with decimals compiles, e.g., the Bike example: the Alloy output, which cannot express decimals, is compiled in its own run, so its failure only leaves the Alloy view empty.
* The output shows the compiler as `claferc`, once.
* A model with reals or doubles configures with the Choco-based backend, for which clafersg uses Z3: the backend runs `clafersg --repl --useuids --addtypes`, so Choco and Z3 show their variants in claferIG's text with UIDs, as the Alloy-based backend does, and the quality values of claferIG's text (`cost$1 -> 3.5`, or an exact `1/3`) are read, also for the Alloy-based backend, which left them empty. Z3's prompt and last message are recognized.
* The backends' prompts are clafersg's new `Choco> `, `Z3> ` and `Alloy> `, and still those before 0.6.1, `ClaferChocoIG> `, `ClaferZ3IG> ` and `claferIG> `.

* Use the updated shared startup script to check Java `claferc` and `clafersg`, then launch the server under Supervisor from any working directory without probing the retired executables.

* Run the Alloy backend through Java `clafersg --backend alloy`, keeping saved backend selections, UID/type annotations, scope controls and single-state temporal variants. Server and browser coverage exercise Alloy with both legacy executables blocked.

* Exercise the real server and browser in CI with Java compilation, enumeration, scopes, reload, imports, uploads, variant filtering/downloads and error recovery, with Haskell compilation blocked.
* Keep compilation readiness separate from solver completion, so recompiling after a solver exits cannot return an old result. Failed compilations now show their diagnostics without parsing cleared JSON and leaving the browser stuck loading.
* Compile models with Java `claferc` and check that compiler at startup, through the updated shared platform. The server configuration can select `clafer` explicitly for a legacy installation.

##### ClaferConfigurator Version 0.6.0, Nov 29, 2026

Minor release with Clafer 0.6.0.

* The Choco-based backend runs `clafersg --file model.cfr`: clafersg reads the model itself, with its Java frontend, so the server no longer compiles the `.js` output (`-m choco`), and "Choco JS" is no longer an output. clafersg gets the same restrictions of the imports as clafer and claferIG (ClaferToolsUICommonPlatform).
* Whether a model is temporal comes from its rich explicit model (`-m clafer`, compiled but not shown), whose options have a trace length (`--tl=`) only for a temporal model, instead of the compiler's message that it has no Choco output (ClaferToolsUICommonPlatform).
* The Choco backend runs `clafersg`, the new name of `chocosolver`, from `PATH`; Clafer Tools 0.6.0 no longer installs `chocosolver`.
* The JSON output is shown as text, as in the other tools, not in a frame.
* A format with `"shows_compilation_errors": "false"` is empty after a failed compilation (ClaferToolsUICommonPlatform).

##### ClaferConfigurator Version 0.5.8, Nov 15, 2026

Minor release with Clafer 0.5.8.

* Temporal models are accepted: their variants are their static configurations, which the Alloy-based backend generates as traces of length 1 (`claferIG --tl=1`) and the Feature and Quality Matrix shows as instances. The Choco-based backend supports only static models, so it is disabled for a temporal model. For example, a scenario model with `final` features and a constraint `[ immobile => (blocking <=> X blocking) ]` has the same 112 variants as its copy without `final` and without the constraint. Temporal models were rejected as not supported.
* With the Alloy-based backend, getting more instances than the model has stops at the last one with "No more instances found."; the generation did not recognize the message of claferIG and kept waiting.

##### ClaferConfigurator Version 0.5.7, Nov 8, 2026

Minor release with Clafer 0.5.7.

* The Feature and Quality Matrix and the labels of the objectives show the clafers by their UIDs, which are their names since Clafer 0.5.7, qualified only where a name is not unique (`x__size`). They cut `c<digits>_` out of the UIDs, which also cut `abc_def` to `abdef`.
* The client libraries jQuery, jQuery Form, d3, lodash and Chosen are npm dependencies in `package.json`, served from `node_modules` (ClaferToolsUICommonPlatform), so that `npm audit` and Dependabot report their vulnerabilities; they were copies in the commons. Chosen is upgraded from 1.0.0 to 1.8.7, and the HTML5 placeholder shim for old browsers is removed.
* The client code no longer uses jQuery APIs deprecated in jQuery 3 (`.bind`, `.unbind`, `.delegate`, `.hover` and event shorthands such as `.click()`), a step towards jQuery 4.
* multer 2.5.0 and body-parser 1.20.9 (of express) fix denial-of-service advisories of the server.
* The editor is Ace 1.45.2, an npm dependency like the other client libraries, instead of a copy of Ace 1.1 from 2013 in the commons; the Clafer and console highlighting modes are ported to it.
* The server runs on Express 5.3 (was 4.22), whose support continues, and express-rate-limit 8.7.3.
* jQuery 4.0.0 (was 3.7.1). The forms are sent with $.ajax and FormData instead of the unmaintained jQuery Form plugin, and the clafers of the model are suggestions of the field Clafer name(s) of the custom scope (a datalist) instead of the drop-down of the unmaintained Chosen plugin; choosing one fills in its scope.
* The editor highlights Clafer like the VS Code extension: the temporal keywords (`always`, `eventually`, `until`, `initially`, `never`, ...), `initial`, `final`, `assert`, `enum`, `if`/`then`/`else`, `parent`, `dref` and the transition arrows. Braces `{ }` were shown as comments and apostrophes in names (`x'`) as strings, and keywords were case-insensitive.
* The client code uses the browser's own array functions and optional chaining instead of lodash, which is no longer a dependency.
* Clicking the heading of a variant in the Feature and Quality Matrix no longer raises an error; the Configurator has no selection of variants.
* `npm test` runs the tests of the commons, `commons/test`, in a page simulated by jsdom, a development dependency that the deployment (`npm ci --omit=dev`) leaves out: the Feature and Quality Matrix does not select a variant that is removed, and its headings are not selectable in a tool without selection, such as the Configurator, and the clafers are shown by their UIDs as they are.

##### ClaferConfigurator Version 0.5.6, Nov 1, 2026

Minor release with Clafer 0.5.6.

* The help pages are shown with their styles, images and the title and version of the tool: their paths broke when the tool moved to relative URLs in 0.5.5.

##### ClaferConfigurator Version 0.5.5, Oct 27, 2026

Minor release with Clafer 0.5.5.

* Models can use decimals, a new primitive type `decimal` with a fixed number of fractional digits (Clafer 0.5.5), e.g., `cost -> decimal = 19.99`. The Feature and Quality Matrix shows a reference to a decimal as a number, like a reference to an integer; the editor highlights `decimal`.
* Example `Bike.cfr`: a bike with decimal costs and weights.
* The Choco-based backend is described as Choco 6 (chocosolver 0.5.5 uses choco-solver 6.0.2).
* The buttons **URL** and **import** next to the example selector copy the URL of the selected example, to import it into a model elsewhere, and the line `//# OPTIONS --import=Examples/<file>.cfr`, for a model in this tool. Nothing showed the URL of an example. The welcome window, the help and the README explain them.
* The tool can be served under a path behind a reverse proxy, e.g., `https://wiselab.uwaterloo.ca/claferconfigurator/` instead of the port 8093, since its pages and requests use relative URLs (ClaferToolsUICommonPlatform). The live demo link points there.

##### ClaferConfigurator Version 0.5.4, Oct 25, 2026

Minor release with Clafer 0.5.4.

* Models can import other models with `//# OPTIONS --import=...` ([gsdlab/clafer#100](https://github.com/gsdlab/clafer/issues/100)). Since a submitted model may come from anyone, its imports are restricted: only `.cfr` files, local files only from the tool's `Examples` folder (`--import=Examples/<file>.cfr`), and URLs only from public addresses. A model opened with `?claferFileURL=` imports relative to its URL.
* Messages give positions as `model.cfr:line:column` and no longer show the server's folders.
* The welcome window can be closed again: with jQuery 3, its gray backdrop stayed over the page.
* The live demo and model wiki links point to wiselab.uwaterloo.ca.
* [Release](https://github.com/gsdlab/ClaferConfigurator/pull/11)

##### ClaferConfigurator Version 0.5.3, Oct 15, 2026

Minor release with Clafer 0.5.3.

* Runs on current Node.js: Express 4 instead of Express 3, with multer for the uploads; `package-lock.json` pins the dependencies.
* Reads the JSON IR of Clafer 0.5.3. Temporal models are reported as not supported: instance generation works only with static models.
* The example models set their integer ranges in `//# OPTIONS` (`--minint`, `--maxint`), which silently restricted or emptied their optimal instances before.
* The Choco backend runs the `chocosolver` command from `PATH` instead of a fixed path to `chocosolver.jar`.
* Upgraded client libraries: jQuery 3.7.1, lodash 4.18.1, jquery.form 4.3.0 and d3 3.5.17.
* Hardened server: validated uploads, security headers, size and rate limits, errors without stack traces; models can be opened with `?claferFileURL=` only from the URLs in `allowedModelURLs` (or `ALLOWED_MODEL_URLS`).
* [Release](https://github.com/gsdlab/ClaferConfigurator/pull/10)

Earlier versions: see the repository's tags.
