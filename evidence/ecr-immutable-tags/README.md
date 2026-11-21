# Evidence: ECR tag immutability

Measurements for [`content/docs/practices/ecr-immutable-tags.md`](../../content/docs/practices/ecr-immutable-tags.md).

`reproduce.sh` creates two private repositories, one `IMMUTABLE` and one `IMMUTABLE_WITH_EXCLUSION` that keeps
`latest` and `dev-*` mutable, pushes tags twice with Podman (and once through `aws ecr put-image`), lists what's
left, and deletes both repositories. Cost: under US$0.01.

`run-2026-11-21.log` is the output from eu-west-2 (account ID masked). The second push of a protected tag failed when
uploading the manifest (`tag invalid: … cannot be overwritten because the tag is immutable`), and through the API with
`ImageTagAlreadyExistsException`. Excluded tags were overwritten, leaving the previous image untagged.
