# U.S. Tornado Dashboard

This is an interactive dashboard of every recorded U.S. tornado from 1950 to 2022. I built it with Malloy and malloyyo, with help from Claude Code.

## Dataset

The data comes from NOAA's Storm Prediction Center (SPC), which keeps a record of every tornado reported in the U.S.

- Source: https://www.spc.noaa.gov/wcm/
- My copy on Hugging Face: https://huggingface.co/datasets/ninayeats25/tornados

Each row is one tornado. It has the date, the state, the EF rating (how strong it was), how many people were hurt or killed, and how long and wide its path was.

## Data option

I went with **Option A** and put the Parquet file in `docs/` with the website. The file is only 1.5 MB, so it made sense to have the browser load it all at once. After that first load, every filter updates right away instead of waiting on the internet.

## Menus

| Menu | Type | What it helps you figure out |
|---|---|---|
| State | Dropdown | Which states get hit the most, and what time of year a specific state's tornado season peaks |
| EF rating | Multi-select | Whether the patterns look different if you only look at the really strong tornadoes (EF3–EF5) |
| Years | Range slider | How things have changed over time, like comparing the 1970s to the 2010s |

The menus also affect each other. If you pick a state, the EF rating menu only shows ratings that state has actually had.

## What the AI got wrong

The biggest thing I learned is that `malloyyo lint` passing doesn't mean the dashboard actually looks right. Both of these problems passed lint, and I only found them by opening the dashboard and looking at it.

1. **The month chart didn't show up.** Instead of a chart, there was a red error box saying "no viz=line tag was found." The chart was using an old version of the line chart tag. I sent Claude a screenshot of the error, and it fixed it by changing the tag to `# viz=line`.
2. **The labels were messy.** The axes showed raw column names like `tornado_count` and `mo` instead of normal words, the months showed up as numbers, and there was a random dashed line at "740" on two of the charts. I asked Claude to clean up the labels, switch the months to Jan–Dec, and remove the extra line.

## How to run it

To preview the dashboard while working on it:

```bash
malloyyo dashboard dev
```

To build the finished website into `docs/`:

```bash
malloyyo dashboard bundle --out docs --title "U.S. Tornado Dashboard"
```