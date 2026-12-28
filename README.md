# Peek-A-Sound Website

[peekasound.com](https://peekasound.com/) is a static launch page served by GitHub Pages from the root of `main`. Open `index.html` directly in a browser for a local preview. The page needs no build step or installed packages.

The **Say hello** link initially points to the contact section. The inline script prepares a mail link on focus, keyboard or pointer interaction. The encoded address is public.

## Checks

Run these commands from the repository root with the latest Node.js 24 release.

```sh
node scripts/check-static-site.mjs
node --test --experimental-test-coverage scripts/check-static-site.test.mjs
git diff --check
```

The [Static site checks](.github/workflows/pipeline.yml) job runs both Node commands for pull requests and pushes to `main`. The checker verifies the domain, HTML, stylesheet, manifest, icons and game screenshot. The tests exercise the inline contact script and verify that the checker rejects broken files. Coverage measures the checker.

For page changes, also inspect the layout on a phone and a desktop. Tab to **Say hello** and confirm its link target, then repeat with a pointer.
