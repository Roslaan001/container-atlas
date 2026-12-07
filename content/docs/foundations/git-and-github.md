---
title: Use Git and GitHub
description: Track a focused change with Git and understand how GitHub adds collaboration to a repository.
sidebar:
  order: 14
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.developer.git]
  references:
    - title: Pro Git book
      url: https://git-scm.com/book/en/v2
    - title: GitHub repositories
      url: https://docs.github.com/en/repositories/creating-and-managing-repositories/about-repositories
    - title: GitHub pull requests
      url: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests
  known_limitations:
    - Git command output and default branch names depend on local configuration and repository policy.
---

## Learning objectives

- Explain the working tree, staging area, commit and remote branch.
- Create a branch and review the staged diff before recording a change.
- Explain how a GitHub pull request supports review but does not replace local testing.

## A small safe workflow

```sh
git status --short
git switch -c docs/my-topic
git diff
git add path/to/the-file.md
git diff --cached
git commit -m "docs: explain the topic"
```

Review the path printed by `git status` before staging. The working tree is your current file state; the staging area is the proposed next commit; a commit records that snapshot in local repository history. `git diff --cached` is the final review of what the commit contains. Do not stage everything blindly in a repository with unrelated work.

A remote such as GitHub hosts a shared copy. Pushing publishes a branch to that remote; a pull request asks collaborators to review and merge a proposed change. A pull request is not proof that code builds or that technical claims are correct.

## Mistakes, security and exercise

- A commit is not automatically pushed.
- `.gitignore` prevents ordinary untracked files from being added; it does not erase a secret already committed.
- If a credential was committed, revoke/rotate it promptly. Removing it in a later commit does not remove it from history.
- Avoid rewriting shared branch history unless the repository's contribution rules allow it.

Exercise: in a disposable local repository, edit one text file, inspect `git diff`, stage only that file, inspect `git diff --cached`, and commit. Confirm `git status` is clean. Do not configure credentials as part of the exercise.

Next: [read YAML, JSON and environment configuration](/foundations/configuration-formats/).
