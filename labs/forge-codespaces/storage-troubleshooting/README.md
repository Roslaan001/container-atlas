# Kubernetes persistent storage troubleshooting

Investigate two storage failures in a disposable Minikube namespace: a PVC requests a StorageClass that does not exist, then the writer mounts the recovered volume read-only. The lab uses a local Minikube hostPath provisioner. It does not create AWS resources or test EKS/EBS CSI behavior.

## Prerequisites and safety

- Docker, kubectl, and Minikube in the Container Atlas Codespace.
- A Minikube cluster with the `standard` StorageClass. This lab uses the shared Codespaces Minikube profile and cleans up only `forge-storage-lab`.
- Network access to pull `public.ecr.aws/docker/library/busybox:1.36` unless the image is already cached.

The PVC requests 1 GiB in Minikube's local storage. It consumes Codespaces resources only; no billable AWS resources are created.

## Start the incident

Check the current context, start Minikube if needed, and apply the fault manifests:

```sh
kubectl config current-context
minikube start --driver=docker --cpus=2 --memory=2048
kubectl get storageclass
kubectl apply -f labs/forge-codespaces/storage-troubleshooting/incident.yaml
kubectl get pvc,pods -n forge-storage-lab
kubectl get events -n forge-storage-lab --sort-by=.lastTimestamp
```

The `atlas-data` claim stays `Pending` because `atlas-missing-driver` is not installed. The Deployment cannot mount an unbound claim. Find the supported StorageClass and compare it with the PVC specification before changing anything.

## Recover provisioning and diagnose the writer

PVC storage class is immutable. Replace the pending claim with one that uses Minikube's `standard` class, then inspect the writer after the volume binds:

```sh
kubectl scale deployment/data-writer -n forge-storage-lab --replicas=0
kubectl wait --for=delete pod -l app=data-writer -n forge-storage-lab --timeout=120s
kubectl delete pvc atlas-data -n forge-storage-lab
kubectl apply -f labs/forge-codespaces/storage-troubleshooting/claim-recovered.yaml
kubectl wait --for=jsonpath='{.status.phase}'=Bound pvc/atlas-data -n forge-storage-lab --timeout=120s
kubectl scale deployment/data-writer -n forge-storage-lab --replicas=1
kubectl wait --for=jsonpath='{.status.phase}'=Running pod -l app=data-writer -n forge-storage-lab --timeout=120s
kubectl get pvc,pods -n forge-storage-lab
kubectl describe pod -n forge-storage-lab -l app=data-writer
kubectl logs -n forge-storage-lab -l app=data-writer --tail=20
```

The claim should become `Bound`. The writer then enters a restart loop because its volume mount is read-only and it cannot create `/data/probe`. Confirm the `readOnly` setting in the Deployment before applying the fix.

## Fix and verify persistent data

Change only the mount's read-only setting, then verify that the pod writes and retains data across a rollout restart:

```sh
kubectl patch deployment data-writer -n forge-storage-lab --type=json -p='[{"op":"replace","path":"/spec/template/spec/containers/0/volumeMounts/0/readOnly","value":false}]'
kubectl rollout status deployment/data-writer -n forge-storage-lab --timeout=120s
kubectl get pvc,pods -n forge-storage-lab
kubectl exec -n forge-storage-lab deployment/data-writer -- cat /data/probe
kubectl rollout restart deployment/data-writer -n forge-storage-lab
kubectl rollout status deployment/data-writer -n forge-storage-lab --timeout=120s
kubectl exec -n forge-storage-lab deployment/data-writer -- cat /data/probe
```

Both reads should print `persistent-state-ok`. The second read demonstrates that the data lives on the PVC rather than only in the container filesystem.

## Cleanup

Delete only the lab namespace:

```sh
kubectl delete namespace forge-storage-lab --wait=true
```

Keep the shared Minikube cluster if you are using other Codespaces labs. Minikube's local provisioner removes the dynamically provisioned volume with the claim.

## Troubleshooting and limits

- If the claim remains `Pending` after using `standard`, inspect `kubectl describe pvc` and confirm Minikube's `storage-provisioner` pod is healthy.
- If BusyBox cannot be pulled, check Codespaces network access to Amazon ECR Public or retry after the image pull succeeds.
- This lab demonstrates PVC binding, mount configuration, and persistence in a single-node local cluster. It does not validate EKS, the EBS CSI driver, zone topology, snapshots, or production backup and recovery.
