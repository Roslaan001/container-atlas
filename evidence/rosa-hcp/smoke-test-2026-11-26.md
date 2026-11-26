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

Created project `rosa-smoke`, deployed a BusyBox HTTP server, exposed it through a Service and an OpenShift Route, and checked the route from outside the cluster.

- Pod: `rosa-smoke` — `1/1 Running`, zero restarts at validation.
- Service: `rosa-smoke` — ClusterIP, port `8080`.
- Route: `rosa-smoke-rosa-smoke.apps.rosa.atlas-hcp.blo7.p3.openshiftapps.com`.
- HTTP response: `ROSA-smoke-OK` (HTTP route, no TLS termination configured).
- The route was tested with `curl --fail --show-error http://rosa-smoke-rosa-smoke.apps.rosa.atlas-hcp.blo7.p3.openshiftapps.com`.

The smoke-test namespace and workload are intentionally left running for follow-up Container Atlas work. They are a connectivity check, not a production application or a TLS validation.

## Follow-up

Configure the Google identity provider after creating a Google OAuth web client using the ROSA-provided redirect URI:

`https://oauth.atlas-hcp.blo7.p3.openshiftapps.com/oauth2callback/google-1`

Supply the client ID and secret through a secure local CLI session; do not commit them or add them to this evidence. The temporary `cluster-admin` credentials should be removed after a durable identity provider and admin access path have been verified.
