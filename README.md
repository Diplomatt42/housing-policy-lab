# Housing Policy Lab

**What would change if your state paired zoning reform with lower development costs?** Compare five policies in all 50 states and Washington, DC. The measure is private housing units authorized by building permits in 2027–2031. A permit can cover multiple units. Completion, occupied stock, prices and causal effects are outside the estimate.

## Open the tool

Start with **[Housing Policy Lab with state detail](state/index.html)** to compare states and test local data. Download the repository with **Code → Download ZIP**, extract it and open either file in a current desktop browser. Alternatively, use the download button on either linked HTML file. The saved file works on its own, offline. GitHub's code preview displays the source.

| View | Start here | What you can do |
|---|---|---|
| National view | [national/index.html](national/index.html) | Compare the whole map, five switches, standalone results, costs, uncertainty and all 26 settings. |
| National view with state detail | [state/index.html](state/index.html) | Start on the same map. Choose **Open detailed state view** to inspect annual arithmetic, test local evidence and print a legislative brief. |

These are two interfaces to one deterministic model. Both start with the same five reforms turned on and a separate no-reform baseline. No installation, server, API key, account or network connection is needed to use them. A widescreen desktop gives the clearest comparison.

## Review materials

| View | Slide deck | Model and assumptions | Policy comparison |
|---|---|---|---|
| National view | [12 slides](national/HOUSING_POLICY_LAB_SLIDES.pdf) | [13 pages](national/MODEL_AND_ASSUMPTIONS.pdf) | [4 pages](national/POLICY_SCENARIO_COMPARISON.pdf) |
| With state detail | [13 slides](state/HOUSING_POLICY_LAB_SLIDES.pdf) | [14 pages](state/MODEL_AND_ASSUMPTIONS.pdf) | [4 pages](state/POLICY_SCENARIO_COMPARISON.pdf) |

### Recorded demonstrations

* **National view** · [Download the MP4](national/DEMO.mp4?raw=true) (3:03) · [Caption transcript](national/TRANSCRIPT.md)
* **With state detail** · [Download the MP4](state/DEMO.mp4?raw=true) (3:09) · [Caption transcript](state/TRANSCRIPT.md)

Each recording shows the working calculator offline, with visible actions and text captions. There is no audio track.

## Try this in a minute

1. Start in Minnesota. Holding 2025's 20,947 units per year flat gives **104,735** over five years. The package adds about **8,700** under the displayed assumptions.
2. Select **Added units only**. Compare transit by itself with its contribution when you toggle it off and on. The former adds about 166 units. Adding it last adds about 124. **See the math** shows where the difference comes from.
3. Choose California. Switch transit off and on again. Alone it adds about 3,402 units. The other four policies already fill the shared annual capacity limit, leaving **zero additional units** when transit comes last.
4. Under all five reforms, replace California's borrowed cost with a hypothetical **$600,000** per unit. The package gain falls from about 83,085 to 35,440. Restore the original cost before comparing scenarios.

A good next question is which sites actually gain legal rights over current law. The law, cost and response controls are assumptions to check locally. Slower and faster responses are sensitivity tests. They do not measure statistical confidence.

## Reproduce the results

Install Node.js 24 or later. From the repository root run the following command. No npm install is needed.

```sh
node verify.mjs
```

This runs 35 analytical tests, independently checks 51 jurisdictions and 37 columns against [the result ledger](audit/JURISDICTIONS_51.csv), then rebuilds both pages in memory and verifies their release hashes. To regenerate files deliberately, run `node dinner-ui/build.mjs` and `node dinner-ui/build.mjs --state-detail`. The second command builds the version with state detail.

Python 3.10+ and its standard library are enough to test and rebuild the federal data. The first command works offline. The second downloads the source files and records a receipt. The last command includes all source-dependent tests.

```sh
python -B scripts/check_sources.py
python -B scripts/acquire_data.py
python -B scripts/check_sources.py --federal
git diff --exit-code -- data
node verify.mjs
```

To replay cached inputs without connecting again, run `python -B scripts/acquire_data.py --offline`. Keep the versioned federal extracts and the source lock intact. New or unexpected releases are grounds to inspect the source before changing the benchmark.

## Follow a number

* [Data In / Data Out Ledger](docs/DATA_PROVENANCE.md) identifies each input, vintage, transformation, use and limit.
* [Engine](model/engine.mjs) defines the parameters, baseline, shared constraints and resulting units. [Calculation trace](model/calculation-trace.mjs) exposes the arithmetic. [Replay](audit/replay-51.mjs) checks identities and recomputes selected scenarios independently.
* [Shared state](dinner-ui/src/state.mjs), [national view](dinner-ui/src/national-view.mjs) and [state detail](dinner-ui/src/state-view.mjs) keep display behavior separate from the calculation.
* [Disclosures](docs/DISCLOSURES.md), [component inventory](sbom.cdx.json) and [notices](NOTICE) document provenance, tools and terms.

The team **Not In My Backlog** licenses its original software under [Apache-2.0](LICENSE) for reuse with an express patent grant. Data, artwork and fonts retain their own terms. Model 1.3.0 uses the federal-2025-v3 input release.
