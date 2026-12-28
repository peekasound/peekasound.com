# Website maintenance

- This repository is public. Track work in Jira under the website epic. Use the issue key in the lowercase branch name, commit subject and PR title. Keep private ticket details, internal links, local settings and credentials out of the repository and PR.
- Start from current `origin/main`. Confirm authorization before publishing, merging or changing the deployment. A merge to `main` publishes the site through GitHub Pages.
- Keep the page static and dependency-free. Get approval before adding dependencies, paid services or a build step, or changing visuals, copy or interaction.
- Run the [Node checks](README.md#checks) before handoff. Preserve the required job name `Static site checks`. For approved page changes, verify narrow and wide layouts and keyboard and pointer contact behavior in a browser.
- Record the PR, checks, outstanding risks and current status in the Jira story. Keep the contact address out of the raw page source.
