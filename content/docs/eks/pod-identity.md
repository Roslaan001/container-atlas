---
title: "Granting pods AWS permissions with EKS Pod Identity"
description: How EKS Pod Identity grants IAM permissions to Kubernetes pods without OIDC providers or static credentials, how the Pod Identity Agent works, when IRSA is still needed, and how to troubleshoot credential failures.
sidebar:
  order: 7
  label: "Pod Identity and IAM permissions"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  services: [EKS]
  tested_with:
    - Amazon EKS 1.37, EKS Pod Identity Agent v1.3.4
    - AWS CLI 2.41.2, kubectl 1.37.0
  competencies:
    - eks.iam.pod-identity
  references:
    - title: Amazon EKS User Guide — EKS Pod Identity
      url: https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html
    - title: Amazon EKS Best Practices Guide — Workload IAM
      url: https://docs.aws.amazon.com/eks/latest/userguide/identity-and-access-management.html
    - title: IAM Roles for Service Accounts (IRSA) comparison
      url: https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html
  known_limitations:
    - EKS Pod Identity is supported on EKS clusters running Kubernetes 1.24+ and requires modern AWS SDK versions. For clusters deployed on EKS Auto Mode, the Pod Identity Agent is managed directly by AWS and does not appear in kube-system.
---

When a container running in Amazon EKS needs to read from an Amazon S3 bucket, publish to an Amazon SQS queue, or query Amazon DynamoDB, it needs AWS credentials.

Historically, teams made dangerous compromises:
1. **Node IAM Profile (Anti-pattern)**: Granting S3/SQS permissions to the EC2 worker node's IAM role. *Every single container* scheduled on that node inherits those permissions, violating least privilege.
2. **Hardcoded IAM Keys (Severe Anti-pattern)**: Storing `AWS_ACCESS_KEY_ID` in Kubernetes Secrets. Keys do not rotate automatically and easily leak.
3. **IAM Roles for Service Accounts (IRSA)**: Introduced in 2019 using OIDC federation. Secure, but operationally complex: requires creating an IAM OpenID Connect provider for every cluster, maintaining complex trust policy JSON with string matches against cluster OIDC URLs, and running a mutating admission webhook that injects projected token files into pod volumes.

In late 2023, AWS introduced **EKS Pod Identity**. It is now the standard way to grant AWS permissions to pods on Amazon EKS.

```text
┌─────────────────────────────────────────────────────────────┐
│ 1. IAM Role: "app-s3-reader"                                │
│    Trust Policy: Principal: "pods.eks.amazonaws.com"        │
└──────────────────────────────┬──────────────────────────────┘
                               │ bound together via EKS API
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. EKS Pod Identity Association                             │
│    Cluster: production                                      │
│    Namespace: default                                       │
│    ServiceAccount: s3-reader                                │
└──────────────────────────────┬──────────────────────────────┘
                               │
            ┌──────────────────┴──────────────────┐
            ▼                                     ▼
┌───────────────────────────────────┐ ┌───────────────────────────────────┐
│ Pod: api-7bf48                    │ │ Pod Identity Agent (DaemonSet)    │
│ ServiceAccount: s3-reader         │ │ Listens on link-local:            │
│ ┌───────────────────────────────┐ │ │ 169.254.170.23:80                 │
│ │ AWS SDK queries credentials   │─┼─┼─► Validates Pod identity with EKS │
│ │ via container credentials URI │ │ │   Calls STS:AssumeRole for role   │
│ └───────────────────────────────┘ │ │   Returns temporary session token │
└───────────────────────────────────┘ └───────────────────────────────────┘
```

---

## 1. How EKS Pod Identity Works Under the Hood

Unlike IRSA, EKS Pod Identity does **not** rely on OpenID Connect (OIDC) federation, nor does it inject projected service account token volumes into your pod specs.

Instead, it works through a daemon and environment variables:

1. **The Pod Identity Agent**: Runs as a DaemonSet (`eks-pod-identity-agent`) on every worker node. It configures host networking so that calls to `169.254.170.23:80` (or `[fd00:ec2::23]:80` in IPv6) are redirected to the local agent daemon.
2. **Automatic Environment Variable Injection**: When a Pod uses a `ServiceAccount` that has a Pod Identity association, the EKS control plane automatically injects two environment variables into every container in the Pod:
   - `AWS_CONTAINER_CREDENTIALS_FULL_URI="http://169.254.170.23/v1/credentials"`
   - `AWS_CONTAINER_AUTHORIZATION_TOKEN_FILE="/var/run/secrets/pods.eks.amazonaws.com/serviceaccount/eks-pod-identity-token"`
3. **SDK Credential Resolution**: All modern AWS SDKs check `AWS_CONTAINER_CREDENTIALS_FULL_URI` as a standard step in the default credential provider chain. The SDK reads the local token and queries the agent.
4. **Credential Issuance**: The agent validates the token against the EKS control plane, calls the AWS Security Token Service (`sts:AssumeRole`), and returns temporary security credentials (`AccessKeyId`, `SecretAccessKey`, `SessionToken`) valid for up to 12 hours.

---

## 2. Setting Up EKS Pod Identity: Step-by-Step

Setting up Pod Identity requires three declarative steps:

### Step 1: Create an IAM Role with the Pod Identity Trust Policy

The trust policy for Pod Identity is simple and static across all roles. Notice that it trusts the AWS service principal `pods.eks.amazonaws.com` directly, without needing to know your cluster's unique OIDC URL:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "pods.eks.amazonaws.com"
      },
      "Action": [
        "sts:AssumeRole",
        "sts:TagSession"
      ]
    }
  ]
}
```

Attach your required permission policies (for example, `AmazonS3ReadOnlyAccess`) to this role:

```bash
aws iam create-role \
  --role-name AtlasS3ReaderRole \
  --assume-role-policy-document file://trust-policy.json

aws iam attach-role-policy \
  --role-name AtlasS3ReaderRole \
  --policy-arn arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess
```

### Step 2: Create a Kubernetes ServiceAccount

In your Kubernetes manifest, define a normal `ServiceAccount`:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: s3-reader-sa
  namespace: default
```

*(Notice: Unlike IRSA, you do **not** need to add an `eks.amazonaws.com/role-arn` annotation to the ServiceAccount!)*

### Step 3: Create the Pod Identity Association

Link the IAM Role to the Kubernetes `ServiceAccount` using the AWS CLI or CloudFormation/Terraform:

```bash
aws eks create-pod-identity-association \
  --cluster-name my-cluster \
  --namespace default \
  --service-account s3-reader-sa \
  --role-arn arn:aws:iam::111122223333:role/AtlasS3ReaderRole
```

Now, any Pod in namespace `default` specifying `serviceAccountName: s3-reader-sa` automatically inherits the permissions of `AtlasS3ReaderRole`.

---

## 3. Pod Identity vs. IRSA: Which Should You Use?

| Feature | EKS Pod Identity | IAM Roles for Service Accounts (IRSA) |
|---|---|---|
| **Underlying Mechanism** | Agent daemon on node + Link-local endpoint | OIDC Web Identity Federation (`sts:AssumeRoleWithWebIdentity`) |
| **Trust Policy** | Standard `Principal: "pods.eks.amazonaws.com"` | Complex OIDC issuer URL string conditions |
| **Cluster Portability** | Same role can be used across multiple clusters easily | Role trust policy must list each cluster's specific OIDC ID |
| **SDK Compatibility** | Modern SDKs (Boto3 $\ge$ 1.34, Go v2 $\ge$ 1.22, Java $\ge$ 2.22) | All SDKs supporting web identity tokens |
| **Multi-Account Clusters** | Cross-account role assumption requires secondary assume-role | Direct cross-account OIDC federation |
| **Non-EKS (e.g. EKS Anywhere)**| Not supported | Supported (uses standard OIDC discovery) |

> [!TIP]
> Use **EKS Pod Identity** for all new workloads running in Amazon EKS. Use **IRSA** only if your application uses a very old AWS SDK version that cannot be upgraded, if you are running clusters outside AWS (such as EKS Anywhere), or if you require direct cross-account role assumption without intermediate role chaining.

---

## 4. EKS Auto Mode Differences

In standard EKS, you must install the `eks-pod-identity-agent` add-on into `kube-system`:

```bash
aws eks create-addon --cluster-name my-cluster --addon-name eks-pod-identity-agent
```

In **EKS Auto Mode**, AWS manages pod identities directly. The node runtime intercepts link-local credential requests natively. You do not need to install the add-on, and no daemonset runs in `kube-system`.

---

## 5. Troubleshooting Credential Failures

When a pod cannot access AWS resources, follow this diagnostic flow:

```text
1. Check environment variables inside container
   └── AWS_CONTAINER_CREDENTIALS_FULL_URI present?
       ├── NO  ──► Pod Identity Association is missing or namespace/SA name misspelled.
       └── YES ──► Step 2: Query the agent directly.

2. Test link-local connectivity from inside pod
   └── curl http://169.254.170.23/v1/credentials
       ├── Connection refused? ──► Agent daemonset is not running or network policy blocks 169.254.170.23.
       └── AccessDenied?       ──► IAM Role trust policy is missing "pods.eks.amazonaws.com" or sts:TagSession.
```

### Common Failure Modes

1. **`AccessDenied` on `sts:AssumeRole`**:
   - Cause: The IAM role's trust policy forgot `"Action": ["sts:AssumeRole", "sts:TagSession"]`. Pod Identity requires `sts:TagSession` to apply session tags.
2. **Old AWS SDK Version**:
   - Symptom: AWS SDK reports `NoCredentialsError: Unable to locate credentials`.
   - Cause: The application is using an older SDK released before late 2023 that does not check `AWS_CONTAINER_CREDENTIALS_FULL_URI`.
   - Fix: Upgrade the AWS SDK dependency in your application's `package.json`, `pom.xml`, or `requirements.txt`.
3. **Kubernetes NetworkPolicy Blocking Link-Local Traffic**:
   - Symptom: Connection to `169.254.170.23` times out.
   - Cause: A restrictive egress `NetworkPolicy` is blocking link-local IP ranges.
   - Fix: Add an egress rule permitting TCP 80 to `169.254.170.23/32`.

---

## Check Yourself

<details>
<summary>1. A developer creates a ServiceAccount and an EKS Pod Identity association, but their container still receives 403 Access Denied when reading from S3. What are the first two things to check?</summary>

1. Verify that the container's AWS SDK version supports container credential resolution via `AWS_CONTAINER_CREDENTIALS_FULL_URI` (SDK versions released in 2024 or later).
2. Check the IAM Role's trust policy to verify that `Principal.Service` is set to `pods.eks.amazonaws.com` and that `sts:TagSession` is allowed in the actions.

</details>

<details>
<summary>2. Why does EKS Pod Identity make it easier to share an IAM role across dev, staging, and prod clusters than IRSA?</summary>

Under IRSA, an IAM role's trust policy had to explicitly hardcode the OIDC Issuer URL string for every individual cluster (`oidc.eks.region.amazonaws.com/id/CLUSTER1`). With EKS Pod Identity, the trust policy is static (`Principal: { Service: "pods.eks.amazonaws.com" }`), and the authorization is governed entirely by the EKS Pod Identity Association in each cluster.

</details>

---

## Related

- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): foundational workload primitives.
- [What EKS Auto Mode runs for you](/eks/auto-mode-components/): built-in EKS Pod Identity management.
- [Expose only the load balancer, and connect services by security group](/networking/exposure-and-security-groups/): network security best practices.
