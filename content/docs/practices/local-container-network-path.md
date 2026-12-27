---
title: Trace a local container network path
description: Inspect network namespaces, routes and name-based connectivity on a disposable Finch or Docker network, then separate a port failure from a network-name failure.
sidebar:
  order: 23
atlas:
  type: practice
  status: locally-tested
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: intermediate
  environment: local
  competencies:
    - foundations.networking.model
    - foundations.networking.basics
    - foundations.networking.ip-subnets
    - foundations.namespaces.inspect
    - docker.networking.connect
  references:
    - title: Finch network command reference
      url: https://runfinch.com/docs/cli-reference/finch_network/
    - title: Finch exec command reference
      url: https://runfinch.com/docs/cli-reference/finch_exec/
    - title: Finch running containers and VM access
      url: https://runfinch.com/docs/getting-started/running-containers/
    - title: Linux network namespaces
      url: https://man7.org/linux/man-pages/man7/network_namespaces.7.html
    - title: Docker bridge network driver
      url: https://docs.docker.com/engine/network/drivers/bridge/
  known_limitations:
    - This exercise validates local container-name resolution and TCP reachability. It does not require or prove a particular host bridge, veth, firewall backend, CNI, or Kubernetes Service implementation.
    - Finch on macOS and Windows runs Linux containers inside a managed Linux VM. The workstation's interfaces are not the Linux container host's interfaces; use Finch's documented VM access when inspecting host-side Linux state.
    - Treat the named network as a connectivity fixture, not a security boundary; keep this exercise to disposable images and do not use it for untrusted workloads.
    - Verified end-to-end on Finch (including /etc/hosts, Python CIDR check, .invalid lookup, namespace/route inspection, port 81 refusal, and cleanup) on 2026-12-27 (evidence/local-container-network-path/2026-12-27.md); Docker substitution has not been separately recorded.
    - The exercise is local and self-assessed. Container Atlas does not receive command output or independently verify competency.
  tested_with:
    - Finch a7d1a28055983643f2c9f3362d02f3868274fe11 on Fedora Linux 45 x86_64, nerdctl 2.0.3, containerd 2.4.2, runc 1.5.3
    - docker.io/library/nginx:1.27-alpine, resolved index sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
    - docker.io/library/busybox:1.36.1, resolved index sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662
  execution_evidence:
    - path: evidence/local-container-network-path/2026-12-27.md
      date: 2026-12-27
  assessment:
    mode: practical
    objective: Separate runtime name resolution, TCP reachability, and listening-port evidence on a disposable local container network.
    task: Trace one successful service-name request, one deliberately unresolvable name, and one request to the wrong listening port. Record the output and explain what each observation does and does not establish.
    acceptance_criteria:
      - Record the exact successful request by container name and the returned HTTP result.
      - Capture the exact resolver output for an unused .invalid name and describe the observed failure without changing resolver or host configuration.
      - Compare the wrong-port failure with the successful request and distinguish connection refusal from timeout where the runtime exposes that evidence.
      - Explain what the route tables and runtime network inspection show, and name at least one part of the host dataplane they do not prove.
      - Compare the resolved server address and a second candidate against the reported CIDR prefix, and identify whether the reported IPv4 range is RFC 1918 private space.
      - Recognize IPv6 notation and avoid claiming that the local network tested IPv6 when it did not report or use an IPv6 address.
    evidence: explanation
    evaluation: self-assessed
---

## Scenario

Two containers share a user-defined local network. A client can reach a web server by its container name, but a request to the wrong port fails. Trace what the containers can observe, explain which network namespace each process uses, and distinguish name resolution from a listening-port problem.

This exercise uses Finch by default and also works with Docker by replacing `finch` with `docker`. It creates only local containers and one user-defined network. It creates no AWS resources and costs **US$0 in AWS**. Pulling the images uses local disk and network bandwidth. A local container network is not a security boundary between untrusted workloads.

## Prerequisites and setup

- Complete [the Linux networking model](/foundations/networking-model/) and [Docker networking and service discovery](/docker/networking-and-service-discovery/).
- Start Finch or Docker and confirm the selected context/runtime before creating resources.
- Use disposable images only. Do not mount host directories, publish ports, use privileged mode, or run this against a production runtime.

Record the runtime and create the user-defined network:

~~~console
$ finch version
$ finch network create atlas-path
$ finch network inspect atlas-path
~~~

`finch network inspect` shows the runtime's view of the network. Record its driver and any subnet or gateway information shown; output differs by runtime and platform. Do not infer a Linux bridge from the network name alone.

## Start a server and a separate probe

Start a disposable web server and a long-lived client on the same network:

~~~console
$ finch run --detach --name atlas-web --network atlas-path docker.io/library/nginx@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
$ finch run --detach --name atlas-probe --network atlas-path docker.io/library/busybox@sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662 sleep 300
~~~

Inspect the resolver entry available to the probe container:

~~~console
$ finch exec atlas-probe grep atlas-web /etc/hosts
~~~

Finch/nerdctl may place container-name aliases in `/etc/hosts`, so this entry is not evidence that a DNS query returned the address. On Docker user-defined bridge networks, Docker uses its embedded DNS server (`127.0.0.11`) instead of writing peer container aliases to `/etc/hosts`, so `grep atlas-web /etc/hosts` exits non-zero and you can inspect resolution with `docker exec atlas-probe nslookup atlas-web`. State whether your name-based request used a runtime-managed hosts entry or DNS evidence.

Ask the probe container to request the server by its container name:

~~~console
$ finch exec atlas-probe wget -qO- http://atlas-web:80/
~~~

The request should return the nginx welcome page. Record the command and result. Resolve the server name to the address returned by the runtime if your resolver tools are available; do not treat name resolution alone as proof of TCP reachability.

Once you have both the inspected network subnet and the resolved server address, if the runtime reported an IPv4 subnet, use the Python standard library on the host to check the server address and a second candidate address against that prefix. Substitute the exact subnet and two IPv4 addresses from your own output:

~~~console
$ python3 -c 'import ipaddress
network = ipaddress.ip_network(input("subnet (CIDR): "), strict=False)
for label in ("resolved server address", "second candidate address"):
    address = ipaddress.ip_address(input(f"{label}: "))
    print(f"{address} in {network}: {address in network}")'
~~~

Explain how the prefix length determines membership. State whether the reported range is one of the RFC 1918 private IPv4 ranges (`10.0.0.0/8`, `172.16.0.0/12`, or `192.168.0.0/16`). Recognize that addresses such as `::1` use IPv6 notation. If the runtime reports no IPv6 subnet, record that as a limit of this fixture rather than inferring that IPv6 is unavailable on the host.

Now request a name reserved for names that should not resolve:

~~~console
$ finch exec atlas-probe wget -qO- -T 3 http://atlas-no-such-host.invalid:80/
~~~

Keep the exact output and exit status. The expected result is a name-resolution failure. A resolver timeout is still different evidence from a refused TCP connection, so state which result your runtime actually returned. Do not add a hosts-file entry or change the network to force a result.

## Compare network namespace and route evidence

Inspect the network namespace link and route table from each container:

~~~console
$ finch exec atlas-web sh -c 'readlink /proc/self/ns/net; cat /proc/net/route'
$ finch exec atlas-probe sh -c 'readlink /proc/self/ns/net; cat /proc/net/route'
~~~

The namespace identifiers should differ because these are separate containers. Interpret `/proc/net/route` as the route table visible to each process; do not assume it reveals every host-side forwarding step. Compare these observations with `finch network inspect atlas-path` and explain which part is runtime metadata and which part is process-visible Linux state.

If you are on a Linux host and have permission to inspect its network, read the host's links and routes without changing them:

~~~console
$ ip -d link show
$ ip route show table all
~~~

Look for evidence that helps relate the container endpoint to the host network. A bridge or veth may be present in a particular runtime configuration, but their absence from this view does not by itself mean the connection is broken. Do not run these host commands on macOS or Windows and treat their output as the Finch Linux host. On those platforms, consult Finch's documentation for opening its Linux VM; VM networking is separate from the workstation's interfaces.

## Separate a port failure from the network path

Keep the service name and address the same, but request a port where nginx is not listening:

~~~console
$ finch exec atlas-probe wget -qO- -T 3 http://atlas-web:81/
~~~

Record the exact error. Compare it with the successful request to port 80. Explain what evidence supports a name-resolution failure, a refused connection, or a timeout. Do not change host firewall rules or container networking to force a particular error.

Restore the known-good request and confirm the server still responds:

~~~console
$ finch exec atlas-probe wget -qO- http://atlas-web:80/
~~~

## Evidence and acceptance criteria

Keep a short report containing:

- Finch or Docker version and host operating system.
- The named network's inspected driver and any reported address information.
- The resolved server address, the inspected subnet and gateway, and two CIDR membership results.
- Both container network-namespace identifiers and their visible route tables.
- The successful name-and-port request and the failed wrong-port request.
- The unused `.invalid` request and its exact resolver output.
- A packet-path sketch showing process, network namespace, runtime-managed network, destination name/address, TCP port, and listening process.
- One limitation in what your local observations prove about the host dataplane.

The exercise is complete when the report distinguishes process-visible routes from runtime/host network state, and separates name resolution from TCP listener behavior. If the observed output differs from the expected behavior, preserve it and investigate the runtime version rather than editing the result.

Do not submit local command output, host paths, usernames, or private network details to Container Atlas. This is a structured local investigation and self-assessment; it does not mark a competency as independently demonstrated.

## Cleanup

Remove only the resources created for this exercise:

~~~console
$ finch rm --force atlas-web atlas-probe
$ finch network rm atlas-path
$ finch ps --all
$ finch network ls
~~~

Confirm that the two named containers and the `atlas-path` network are gone. Do not use a global prune command, which could remove resources unrelated to this exercise.
