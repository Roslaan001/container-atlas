---
title: Use Git and GitHub
description: Track a focused change with Git and understand how GitHub adds collaboration to a repository.
sidebar:
  order: 14
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.developer.git]
  references:
    - title: Pro Git book
      url: https://git-scm.com/book/en/v2
    - title: Git diff reference
      url: https://git-scm.com/docs/git-diff
    - title: GitHub repositories
      url: https://docs.github.com/en/repositories/creating-and-managing-repositories/about-repositories
    - title: GitHub pull requests
      url: https://docs.github.com/en/pull-requests/reference/pull-requests
  known_limitations:
    - Git command output and default branch names depend on local configuration and repository policy.
---

## Learning objectives

- Explain the working tree, staging area, commit and remote branch.
- Create a branch and review the staged diff before recording a change.
- Explain how a GitHub pull request supports review but does not replace local testing.

## A small safe workflow

Start with a clean working tree and staging area. Replace the example path with an existing tracked file. Create the branch before editing, then inspect the change before staging it.

```sh
git status --short
git switch -c docs/my-topic
```

After editing the file, run:

```sh
git diff -- path/to/the-file.md
git add path/to/the-file.md
git diff --cached
git commit -m "docs: explain the topic"
```

The working tree contains your current files. The staging area holds the version of each file Git will record in the next commit. `git diff` shows changes to tracked files that are not yet staged (differences between the working tree and the staging area). Review new, untracked files directly. After staging, use `git diff --cached` to check the entire proposed commit. If you edit a file again, stage it again to include the later edit.

A remote such as GitHub hosts a shared copy. Pushing publishes a branch to that remote; a pull request asks collaborators to review and merge a proposed change. A pull request is not proof that code builds or that technical claims are correct.

## Mistakes, security and exercise

- A commit is not automatically pushed.
- `.gitignore` normally keeps matching untracked files out of commits. Files already tracked by Git are unaffected.
- If a credential was committed, revoke/rotate it promptly. Removing it in a later commit does not remove it from history.
- Avoid rewriting shared branch history unless the repository's contribution rules allow it.

Exercise: in a disposable local repository, edit one text file, inspect `git diff`, stage only that file, inspect `git diff --cached`, and commit. Confirm `git status` is clean. Do not configure credentials as part of the exercise.

Next: [read YAML, JSON and environment configuration](/foundations/configuration-formats/).
