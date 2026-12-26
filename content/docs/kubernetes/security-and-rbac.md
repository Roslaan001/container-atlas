---
title: Kubernetes security and RBAC
description: Understand Kubernetes users and service accounts, role-based access and Pod security boundaries.
sidebar:
  order: 6
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies: [kubernetes.security.rbac]
  references:
    - title: RBAC authorization
      url: https://kubernetes.io/docs/reference/access-authn-authz/rbac/
    - title: Service Accounts
      url: https://kubernetes.io/docs/concepts/security/service-accounts/
    - title: Security Context
      url: https://kubernetes.io/docs/tasks/configure-pod-container/security-context/
    - title: Pod Security Standards
      url: https://kubernetes.io/docs/concepts/security/pod-security-standards/
    - title: Admission controllers
      url: https://kubernetes.io/docs/reference/access-authn-authz/admission-controllers/
  known_limitations:
    - This lesson and exercise were reviewed against Kubernetes documentation rather than executed in a recorded local cluster run.
    - Authentication integration is distribution-specific; Kubernetes RBAC authorizes identities after authentication and does not itself create a human identity provider.
---

Prerequisites: [Kubernetes architecture and local clusters](/kubernetes/architecture-and-local-clusters/) and [configuration and storage](/kubernetes/configuration-and-storage/).

## Learning objectives

- Distinguish authentication, authorization and admission.
- Read a Role and RoleBinding scope and explain a service account's purpose.
- Identify security context settings that reduce workload privilege.

## Identity and permissions

Authentication establishes an identity. Authorization decides whether it may perform an action. Admission can validate or mutate API objects before persistence. **RBAC** grants permissions through Roles/ClusterRoles and RoleBindings/ClusterRoleBindings. A Role is namespaced; a ClusterRole can describe cluster-scoped or reusable rules. Binding scope matters: a ClusterRoleBinding grants cluster-wide subject access according to its rules.

Service accounts represent workload identities inside a cluster. Create dedicated accounts where needed and grant only the API actions and resources the application needs. Many workloads need no Kubernetes API access; disable or avoid token mounting where supported and appropriate. Cloud identity integration, such as EKS Pod Identity or IRSA, is a separate provider-specific topic.

## Pod security

Security contexts control settings such as user/group IDs, privilege escalation, Linux capabilities, seccomp profile and filesystem behavior. Prefer non-root, drop unnecessary capabilities, avoid privileged containers and host namespaces, and apply Pod Security Standards or an admission policy appropriate to the cluster. Some applications require additional privileges; document and constrain those exceptions.

Do not treat namespace separation as a complete security boundary. RBAC, network policy, node isolation, secrets handling, admission controls, image provenance and runtime protections work together.

## Troubleshooting and exercise

`Forbidden` usually means the authenticated identity lacks an authorized verb/resource/scope under RBAC—or that an admission control such as Pod Security Admission rejected the request; inspect the exact identity, message, and request. A missing API object can instead reflect namespace/context or resource name. Use `kubectl auth can-i VERB RESOURCE --as=...` only where permitted; impersonation itself requires authorization.

Exercise: write a namespaced Role granting `get` on ConfigMaps and a RoleBinding to a dedicated service account in a local cluster. Explain why it cannot list Secrets or act in another namespace. Delete the test Role, RoleBinding, and ServiceAccount (or scratch namespace) afterward. Do not use cluster-admin credentials for application processes.

Next: [scaling and troubleshooting](/kubernetes/scaling-and-troubleshooting/).
