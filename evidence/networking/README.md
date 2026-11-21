# Evidence: networking errors

`reproduce-fargate.sh` runs a small TCP "database" task that only accepts its app's security group, and a client that tries several targets. The Kubernetes Service evidence comes from `../eks/client-job.yaml` (with `manifests-round2.yaml` applied).

**Cost:** a few US cents. Read the script header first.

## Results (2026-11-19, eu-west-2)

| Case | Time | Error |
|---|---|---|
| Allowed connection | ~180 ms | connected |
| Port with nothing listening | 0 ms | `Connection refused` |
| Hostname that doesn't exist | 1 ms | `Name does not resolve` |
| Client security group not allowed by the database | ~10.1 s | `timed out` |
| EKS Service whose selector matches no pod | 1–2 ms | `Connection refused` |
| EKS Service name that doesn't exist | 5.0 s | `Try again` |
| EKS Service in the wrong namespace | 3 ms | `Name does not resolve` |

An extra check from the Fargate client to `api.ecr.eu-west-2.amazonaws.com:443` timed out in the first two runs although the task pulled its image from the internet. The cause was the client, not the network: `app/client.py` read from every connection, and an HTTPS server sends nothing until the client starts TLS. The client now times the connect and the read separately. `run-2026-11-21.log` (account ID masked) shows the connection to ECR succeeding in 2 ms, and the other results unchanged.
