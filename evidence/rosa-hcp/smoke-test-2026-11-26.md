# ROSA HCP live validation — 2026-11-26

## Cluster

- Cluster: `atlas-hcp` (ROSA Hosted Control Planes)
- Region: `eu-west-2`
- OpenShift: `4.22.22`
- API: `https://api.atlas-hcp.blo7.p3.openshiftapps.com:443`
- Console: `https://console-openshift-console.apps.rosa.atlas-hcp.blo7.p3.openshiftapps.com`
- Worker topology: three Ready worker nodes across `eu-west-2a`, `eu-west-2b`, and `eu-west-2c`
- Identity: temporary `cluster-admin` exists for setup; a durable Google identity provider remains pending OAuth client ID and secret.

## Platform health

Validated with `oc get nodes -o wide` and `oc get co`:

- All three worker nodes reported `Ready`.
- All listed cluster operators reported `AVAILABLE=True`, `PROGRESSING=False`, and `DEGRADED=False`.
- The workload pod was admitted under the default `restricted-v2` security context constraint.

## Application smoke test

Created project `rosa-smoke`, deployed a BusyBox HTTP server, exposed it through a Service and an edge-terminated OpenShift Route, and checked the route from outside the cluster.

- Pod: `rosa-smoke` — `1/1 Running`, zero restarts at validation.
- Service: `rosa-smoke` — ClusterIP, port `8080`.
- TLS route: `rosa-smoke-tls-rosa-smoke.apps.rosa.atlas-hcp.blo7.p3.openshiftapps.com` (`edge` termination, HTTP redirect enabled).
- HTTP check: returned `302` and redirected to HTTPS.
- HTTPS check: returned `ROSA-smoke-OK` using the ingress wildcard certificate.
- The original plaintext route and temporary SCC probes were removed after validation. The workload, Service, and TLS route remain running for Container Atlas follow-up work.

This is a connectivity and route TLS check, not a production application.

## Additional lab checks

- **Restricted SCC:** The running app pod received SCC `restricted-v2` and UID `1000850000`. A temporary app service account with edit access only in `rosa-smoke` was able to create a normal pod; the pod ran under `restricted-v2` with a cluster-assigned non-root UID. The same identity's root-user pod was rejected at admission because UID `0` falls outside the namespace's allocated UID range. The temporary service account, role binding, and test pod were removed.
- **Cluster diagnostics:** `oc status -n rosa-smoke`, node readiness, and cluster operator status were checked. All three nodes were Ready and all operators were Available without progressing or degraded conditions. This validates the basic diagnostic workflow; no platform failure was injected.
- **GitOps and Pipelines:** No OpenShift GitOps or Pipelines subscriptions or workloads were installed at validation time, so those labs remain untested.

## Follow-up

Configure the Google identity provider after creating a Google OAuth web client using the ROSA-provided redirect URI:

`https://oauth.atlas-hcp.blo7.p3.openshiftapps.com/oauth2callback/google-1`

Supply the client ID and secret through a secure local CLI session; do not commit them or add them to this evidence. The temporary `cluster-admin` credentials should be removed after a durable identity provider and admin access path have been verified.
