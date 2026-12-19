# Kubernetes custom-resource schemas

These vendored JSON schemas are used only for static manifest shape validation by Kubeconform. They do not prove that a controller is installed, that admission accepts a resource, or that the resource behaves correctly.

The three schemas in this directory were copied from Datree's CRD catalog at commit `3b743852b824013b4c6f16fbe7668882adb3e9af`. The source commit and SHA-256 digest for each file are recorded in [`content/kubernetes-custom-resource-schemas.json`](../../content/kubernetes-custom-resource-schemas.json), and the catalog's MIT license is included as [`LICENSE`](LICENSE). The weekly freshness check compares each current upstream file with its recorded digest and emits a review warning on drift; it never replaces a checked-in schema or changes content trust status. Static validation does not prove that the APIs are installed, admitted, or operational.

`route.openshift.io/v1, Route` remains review-only because the checked-in examples target OpenShift 4.22 and the available Kubeconform OpenShift schema set does not cover that version. The Kubeconform inventory check makes this single exception explicit and will fail when a new unregistered custom API group appears.

The ImageValidatingPolicy starter template is structurally checked. Its TODO rules leave it non-operational, so schema validity must not be presented as successful policy enforcement.
