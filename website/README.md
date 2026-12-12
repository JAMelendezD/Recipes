# Our Couple Recipes

## Publish

In [Settings → Pages](https://github.com/JAMelendezD/Recipes/settings/pages), choose **GitHub Actions** as the publishing source. The site and original PDF will be public with ordinary GitHub Pages hosting.

From the repository root, commit and push just the reader and its workflow.

```sh
git add website .github/workflows/cookbook.yml
git commit -m "Add the cookbook reader and publish it with GitHub Pages"
git push origin main
```

Watch [Publish cookbook](https://github.com/JAMelendezD/Recipes/actions/workflows/cookbook.yml) for the deployed URL. If Pages was enabled after the first push, run the workflow manually from that screen. Only the generated site is uploaded.

Bookmark [the cookbook](https://jamelendezd.github.io/Recipes/) or add it to the home screen. Each visit starts at the cover. Tap it to open the book or choose Resume for your last recipe. Swipe, use the arrows, or choose a photo. Tap the cookbook title to return to the cover. Auto always flips pages on every device. Select Fade for a gentler transition. The reader remembers your choice on this device. The ribbon saves a recipe on this device. In Cook mode, tap ingredients and steps to tick them off. The reader requests that the screen stay awake where supported.

## Step by step

Select **Step by step** next to Method on any recipe. Use Back and Next step or the arrow keys. Expand Ingredients for the quantities. Closing the guide saves your place on this device, and Finish resets the guide to the first step. The guide requests a screen wake lock where supported.

## Appearance and installation

The reader starts in your device's light or dark theme. Use the moon or sun in the header to save a preference. The original photos and print pages keep their colors.

Open the hosted site in Safari on your iPhone or iPad. Tap **Share → Add to Home Screen**, enable **Open as Web App** if shown, then tap **Add**. In browsers that offer installation directly, use **Install app** below the cover. Open the installed app once while connected so its cache can fill. Bookmarks, shopping lists, theme and step progress are local. A home-screen app may have separate storage from the browser.

## Shopping list

Tap the basket, add recipes and use the − and + buttons or type a serving count. Each recipe starts at its original yield. Recipes without a numeric yield use batches. Tap **View list** to check off groceries by aisle. Use **Edit recipes** to change quantities or start over.

**Download .txt** saves a small UTF-8 checklist with aisle icons and current check marks. **Copy list** is also available where the browser supports clipboard access. Your plan and check marks stay in this browser. Changing a quantity resets its check mark.

The list uses the ingredient tables in your recipe files. Matching items are combined when units are compatible. Different units like ounces and cups stay separate. Non-numeric amounts keep their original wording and show the scaling factor if necessary.

## Update

Each push to `main` rebuilds both views.

- The recipe view follows the chapters and recipe inputs in `OCR.tex`. Use the existing recipe macros and put photos in `Pictures/`. The small parser understands this book's format, including both unit syntaxes. If you introduce new LaTeX macros or change the layout of the source, update `build.py` to handle them.
- **View PDF** turns pages of the committed `OCR.pdf`. **Open PDF** opens the original file. When updating the print edition, compile it in your usual environment and include the PDF in your push. The custom LaTeX style is absent from this checkout.
- The recipe view is cached after the first successful online load. PDF page previews are cached as you visit them. Opening the full PDF requires a connection. Accept the refresh prompt when a new edition is ready. Saved recipes and reading positions stay in this browser.

## Preview on Linux

The build needs Python 3.10+, Pillow with WebP support and Poppler's `pdftoppm`. On Ubuntu the packages are `python3-pil` and `poppler-utils`. From the repository root, use a fresh output directory.

```sh
preview=$(mktemp -d)
/usr/bin/python3 website/build.py "$preview"
/usr/bin/python3 -m http.server 8000 --bind 127.0.0.1 --directory "$preview"
```

Open [localhost](http://127.0.0.1:8000/). Stop the server with Ctrl+C. No generated files need to be committed.
