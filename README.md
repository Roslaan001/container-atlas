# Container Atlas

**The open-source container engineering learning and practice platform.**
Learn the concepts, practice the work, and investigate the failures.

Container Atlas is a free, open-source learning and engineering platform for container workloads on Amazon ECS, Amazon EKS, AWS Fargate, Lambda container images, AWS Batch, Elastic Beanstalk, Red Hat OpenShift Service on AWS (ROSA), and Amazon ECR. The public learning site requires no Container Atlas account. Progress is stored in the browser by default. Optional Codespaces and hosted sandbox activities have their own sign-in and usage requirements. Learning follows one cycle:

> **Understand → Build → Break → Investigate → Resolve → Improve**

**Read it at [container-atlas.amplify.app](https://container-atlas.amplify.app/).**

The [source repository](https://github.com/Roslaan001/container-atlas) is the place to fork the project, report a problem, or propose an evidence-backed incident for maintainer review. If Container Atlas is useful, a GitHub star helps others find it.

## What makes it different

- **Competencies, not pages.** The roadmap is a graph of things you can *do*, with role-based views over the same material.
- **An Incident Library with traceable evidence.** Each incident states whether its evidence was reproduced locally, reproduced in AWS, or taken from documentation.
- **Honest trust labels.** Each page shows whether it is a draft, locally tested or AWS verified, and when it was last reviewed.
- **AWS labs with cost and cleanup guidance.** Standard labs run in an account you control. The public site does not request credentials for your AWS account; a separate, optional sandbox provides isolated AWS sessions for supported labs ([architecture](docs/adr/0002-no-hosted-account-connection.md), [sandbox design](docs/adr/0004-hosted-sandbox.md)).

## Repository layout

```text
content/                 All learning content (CC BY 4.0)
  competencies/*.yaml    The competency graph that drives the roadmap
  docs/                  Lessons, practices, incidents, labs (Markdown/MDX)
apps/website/            Astro + Starlight site that renders content/
apps/sandbox-broker/     Hosted sandbox broker (AWS migration is prepared; cutover is pending)
sandbox/                 AWS organization templates and sandbox cleanup function
scripts/                 Content and link checks used by CI
evidence/                Scripts that reproduce incident evidence, locally and in AWS
labs/                    CloudFormation, cleanup and verification scripts for AWS labs
docs/adr/                Architecture decision records
```

## Run locally

Requires Node.js 22.18 or later.

```console
npm install
npm run dev      # http://localhost:4321
npm run check    # content checks, build, internal links and built-site tests
npx playwright-core install chromium
npm run test:browser    # learner journeys against the local Amplify static bundle
```

Or skip the setup: the repository has a dev container (`.devcontainer/`) with Node.js, Docker, the AWS CLI and kubectl, so it opens ready to use in GitHub Codespaces or in an editor with Dev Containers support. The same environment runs the foundations lessons and the labs.

### Update prices

The [cost estimator](https://container-atlas.amplify.app/pricing/) reads `content/pricing/prices.json`, a dated snapshot of the AWS Price List. To refresh it (needs the AWS CLI with any credentials, for EC2 prices):

```console
node scripts/update-prices.mjs
```

Check the diff before committing. If ROSA's fees changed, update `ROSA_FEES` in the script from the ROSA pricing page.

## Hosting migration

The production site is hosted by AWS Amplify Gen 3 at https://container-atlas.amplify.app. Pull request previews use the Amplify preview environment. The sandbox broker runs on AWS Lambda, API Gateway and DynamoDB in eu-west-2. The old D1 history was not imported because it contains no important data. Signed-in roadmap progress sync is available when its GitHub OAuth settings are configured in Amplify.

To deploy the current source to Amplify, run `aws amplifygen3 deploy` from the repository root. The sandbox OAuth callback still needs to be switched to the AWS broker before learner sign-in can move off the legacy Worker.

Live production site: https://container-atlas.amplify.app

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the current contribution scope. The maintainer selectively reviews evidence-backed incident proposals. Report software or content problems through GitHub Issues; other content, lab, or feature work should be discussed with the maintainer before starting.

The repository currently has one listed maintainer. Proposals are reviewed case by case, and response times depend on availability.

## Licence

- Code (everything outside `content/`): [Apache License 2.0](LICENSE).
- Educational content in `content/`: [Creative Commons Attribution 4.0](content/LICENSE). Code snippets inside content are additionally available under Apache 2.0, so you can paste them into your own projects.
